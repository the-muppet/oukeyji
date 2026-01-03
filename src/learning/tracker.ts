/**
 * Learning tracker for Oukeyji Board.
 * Uses SM-2 spaced repetition to track shortcut mastery.
 */
import * as vscode from 'vscode';
import {
  SpacedRepetitionRecord,
  createRecord,
  sm2,
  inferQuality,
  intervalToLevel,
  isDue,
  isMastered as checkMastered,
  Quality
} from './sm2';

export type LearningLevel = 'new' | 'learning' | 'familiar' | 'known' | 'mastered';

// Re-export for consumers
export { SpacedRepetitionRecord };

/**
 * Tracks shortcut usage across sessions using VS Code's global state.
 * Shortcuts progress through levels based on SM-2 intervals.
 */
export class LearningTracker {
  private static readonly STORAGE_KEY = 'oukeyji.shortcutUsage.v2';
  private static readonly V1_KEY = 'oukeyji.shortcutUsage';
  private records: Map<string, SpacedRepetitionRecord> = new Map();
  private readonly context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
    this.load();
  }

  // ===========================================================================
  // Persistence
  // ===========================================================================

  private load(): void {
    const stored = this.context.globalState.get<Record<string, SpacedRepetitionRecord>>(
      LearningTracker.STORAGE_KEY,
      {}
    );
    this.records = new Map(Object.entries(stored));
  }

  private save(): void {
    const obj: Record<string, SpacedRepetitionRecord> = {};
    this.records.forEach((v, k) => {
      obj[k] = v;
    });
    this.context.globalState.update(LearningTracker.STORAGE_KEY, obj);
  }

  // ===========================================================================
  // Core API
  // ===========================================================================

  /**
   * Records a shortcut usage with quality inference.
   */
  recordUsage(
    shortcutId: string,
    source: 'keybinding' | 'palette' | 'codelens' | 'hint' = 'keybinding',
    hintWasVisible: boolean = false
  ): void {
    const record = this.getOrCreate(shortcutId);
    const timeSinceLastUse = record.lastUsed > 0 ? Date.now() - record.lastUsed : 0;

    const quality = inferQuality(source, hintWasVisible, timeSinceLastUse);
    const updated = sm2(record, quality);

    updated.lastUsed = Date.now();
    updated.totalUses++;

    this.records.set(shortcutId, updated);
    this.save();
  }

  private getOrCreate(shortcutId: string): SpacedRepetitionRecord {
    let record = this.records.get(shortcutId);
    if (!record) {
      record = createRecord(shortcutId);
      this.records.set(shortcutId, record);
    }
    return record;
  }

  // ===========================================================================
  // Queries
  // ===========================================================================

  /** Gets the full record for a shortcut. */
  getRecord(shortcutId: string): SpacedRepetitionRecord | undefined {
    return this.records.get(shortcutId);
  }

  /** Gets the learning level for a shortcut. */
  getLevel(shortcutId: string): LearningLevel {
    const record = this.records.get(shortcutId);
    if (!record) return 'new';
    return intervalToLevel(record);
  }

  /** Returns true if shortcut is mastered. */
  isMastered(shortcutId: string): boolean {
    const record = this.records.get(shortcutId);
    if (!record) return false;
    return checkMastered(record);
  }

  /** Returns true if the shortcut should be shown in suggestions. */
  shouldShow(shortcutId: string): boolean {
    const config = vscode.workspace.getConfiguration('oukeyji');
    const rotateGraduated = config.get('rotateGraduated', true);

    if (!rotateGraduated) return true;

    const record = this.records.get(shortcutId);
    if (!record) return true;
    if (isDue(record)) return true;
    if (checkMastered(record)) return false;

    return true;
  }

  /** Gets shortcuts due for review. */
  getDueForReview(): SpacedRepetitionRecord[] {
    const now = Date.now();
    return Array.from(this.records.values())
      .filter(r => r.nextReviewDue <= now && r.totalUses > 0)
      .sort((a, b) => a.nextReviewDue - b.nextReviewDue);
  }

  // ===========================================================================
  // Mutations
  // ===========================================================================

  /** Demotes a shortcut (user forgot it). */
  demote(shortcutId: string): void {
    const record = this.records.get(shortcutId);
    if (!record) return;

    const updated = sm2(record, Quality.COMPLETE_BLACKOUT);
    this.records.set(shortcutId, updated);
    this.save();
  }

  /** Resets a single shortcut's progress. */
  resetShortcut(shortcutId: string): void {
    this.records.delete(shortcutId);
    this.save();
  }

  /** Resets all learning progress. */
  reset(): void {
    this.records.clear();
    this.save();
  }

  // ===========================================================================
  // Statistics
  // ===========================================================================

  /** Gets statistics for the dashboard. */
  getStats(): {
    total: number;
    mastered: number;
    dueForReview: number;
    recentlyUsed: Array<{
      id: string;
      level: LearningLevel;
      count: number;
      streak: number;
      lastUsed: number;
    }>;
    byLevel: Record<LearningLevel, number>;
  } {
    const byLevel: Record<LearningLevel, number> = {
      new: 0, learning: 0, familiar: 0, known: 0, mastered: 0
    };

    const recentlyUsed: Array<{
      id: string;
      level: LearningLevel;
      count: number;
      streak: number;
      lastUsed: number;
    }> = [];

    const now = Date.now();
    let dueCount = 0;

    for (const record of this.records.values()) {
      const level = intervalToLevel(record);
      byLevel[level]++;

      if (record.nextReviewDue <= now && record.totalUses > 0) {
        dueCount++;
      }

      // Calculate streak from reviews
      let streak = 0;
      for (let i = record.reviews.length - 1; i >= 0; i--) {
        if (record.reviews[i].quality >= 3) streak++;
        else break;
      }

      recentlyUsed.push({
        id: record.id,
        level,
        count: record.totalUses,
        streak,
        lastUsed: record.lastUsed
      });
    }

    recentlyUsed.sort((a, b) => b.lastUsed - a.lastUsed);

    return {
      total: this.records.size,
      mastered: byLevel.mastered,
      dueForReview: dueCount,
      recentlyUsed: recentlyUsed.slice(0, 10),
      byLevel
    };
  }
}
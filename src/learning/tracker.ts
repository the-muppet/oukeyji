/**
 * Learning tracker for Oukeyji Board.
 * Tracks shortcut usage and graduates mastered shortcuts.
 */
import * as vscode from 'vscode';

export type LearningLevel = 'new' | 'learning' | 'familiar' | 'known' | 'mastered';

interface ShortcutUsage {
  id: string;
  count: number;
  lastUsed: number;
  level: LearningLevel;
  streak: number;          // Consecutive days used
  lastStreakDate?: string; // YYYY-MM-DD of last use for streak tracking
}

// Level thresholds
const LEVEL_THRESHOLDS: Record<LearningLevel, number> = {
  new: 0,
  learning: 3,
  familiar: 7,
  known: 15,
  mastered: 25
};

/**
 * Tracks shortcut usage across sessions using VS Code's global state.
 * Shortcuts progress through levels: new → learning → familiar → known → mastered.
 */
export class LearningTracker {
  private static readonly STORAGE_KEY = 'oukeyji.shortcutUsage';
  private usage: Map<string, ShortcutUsage> = new Map();
  private readonly context: vscode.ExtensionContext;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
    this.load();
  }

  private load(): void {
    const stored = this.context.globalState.get<Record<string, ShortcutUsage>>(
      LearningTracker.STORAGE_KEY,
      {}
    );
    this.usage = new Map(Object.entries(stored));
    
    // Migrate old format (graduated → level)
    for (const [id, usage] of this.usage) {
      if (!usage.level) {
        const oldUsage = usage as any;
        usage.level = oldUsage.graduated ? 'mastered' : this.calculateLevel(usage.count);
        usage.streak = usage.streak ?? 0;
      }
    }
  }

  private save(): void {
    const obj: Record<string, ShortcutUsage> = {};
    this.usage.forEach((v, k) => {
      obj[k] = v;
    });
    this.context.globalState.update(LearningTracker.STORAGE_KEY, obj);
  }

  private calculateLevel(count: number): LearningLevel {
    if (count >= LEVEL_THRESHOLDS.mastered) return 'mastered';
    if (count >= LEVEL_THRESHOLDS.known) return 'known';
    if (count >= LEVEL_THRESHOLDS.familiar) return 'familiar';
    if (count >= LEVEL_THRESHOLDS.learning) return 'learning';
    return 'new';
  }

  private getToday(): string {
    return new Date().toISOString().split('T')[0];
  }

  /** Records a shortcut usage. */
  recordUsage(shortcutId: string): void {
    const today = this.getToday();
    const existing = this.usage.get(shortcutId) || {
      id: shortcutId,
      count: 0,
      lastUsed: 0,
      level: 'new' as LearningLevel,
      streak: 0
    };

    existing.count++;
    existing.lastUsed = Date.now();

    // Update streak
    if (existing.lastStreakDate === today) {
      // Already used today, no streak change
    } else {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString().split('T')[0];
      
      if (existing.lastStreakDate === yesterdayStr) {
        existing.streak++;
      } else {
        existing.streak = 1;
      }
      existing.lastStreakDate = today;
    }

    // Update level
    const newLevel = this.calculateLevel(existing.count);
    if (newLevel !== existing.level && this.levelIndex(newLevel) > this.levelIndex(existing.level)) {
      existing.level = newLevel;
      if (newLevel === 'mastered') {
        vscode.window.showInformationMessage(
          `Congrats! You've mastered [${shortcutId}]. It will now appear less often.`
        );
      }
    }

    this.usage.set(shortcutId, existing);
    this.save();
  }

  private levelIndex(level: LearningLevel): number {
    const order: LearningLevel[] = ['new', 'learning', 'familiar', 'known', 'mastered'];
    return order.indexOf(level);
  }

  /** Gets the learning level for a shortcut. */
  getLevel(shortcutId: string): LearningLevel {
    return this.usage.get(shortcutId)?.level ?? 'new';
  }

  /** Gets the full record for a shortcut. */
  getRecord(shortcutId: string): ShortcutUsage | undefined {
    return this.usage.get(shortcutId);
  }

  /** Returns true if shortcut is mastered. */
  isMastered(shortcutId: string): boolean {
    return this.getLevel(shortcutId) === 'mastered';
  }

  /** Returns true if the shortcut should be shown in suggestions. */
  shouldShow(shortcutId: string): boolean {
    const config = vscode.workspace.getConfiguration('oukeyji');
    const rotateGraduated = config.get('rotateGraduated', true);

    if (!rotateGraduated) {
      return true;
    }

    return !this.isMastered(shortcutId);
  }

  /** Demotes a shortcut by one level. */
  demote(shortcutId: string): void {
    const usage = this.usage.get(shortcutId);
    if (!usage) return;

    const levels: LearningLevel[] = ['new', 'learning', 'familiar', 'known', 'mastered'];
    const currentIndex = levels.indexOf(usage.level);
    
    if (currentIndex > 0) {
      usage.level = levels[currentIndex - 1];
      // Adjust count to match new level
      usage.count = Math.max(0, LEVEL_THRESHOLDS[usage.level]);
      this.save();
    }
  }

  /** Resets a single shortcut's progress. */
  resetShortcut(shortcutId: string): void {
    this.usage.delete(shortcutId);
    this.save();
  }

  /** Resets all learning progress. */
  reset(): void {
    this.usage.clear();
    this.save();
  }

  /** Gets statistics for the dashboard. */
  getStats(): {
    total: number;
    mastered: number;
    recentlyUsed: Array<{
      id: string;
      level: string;
      count: number;
      streak: number;
      lastUsed: number;
    }>;
    byLevel: Record<LearningLevel, number>;
  } {
    const byLevel: Record<LearningLevel, number> = {
      new: 0,
      learning: 0,
      familiar: 0,
      known: 0,
      mastered: 0
    };

    const recentlyUsed: Array<{
      id: string;
      level: string;
      count: number;
      streak: number;
      lastUsed: number;
    }> = [];

    for (const usage of this.usage.values()) {
      byLevel[usage.level]++;
      recentlyUsed.push({
        id: usage.id,
        level: usage.level,
        count: usage.count,
        streak: usage.streak,
        lastUsed: usage.lastUsed
      });
    }

    // Sort by lastUsed descending
    recentlyUsed.sort((a, b) => b.lastUsed - a.lastUsed);

    return {
      total: this.usage.size,
      mastered: byLevel.mastered,
      recentlyUsed: recentlyUsed.slice(0, 10),
      byLevel
    };
  }
}
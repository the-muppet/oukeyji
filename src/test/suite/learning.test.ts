/**
 * Tests for LearningTracker with SM-2 spaced repetition.
 * Uses a mock ExtensionContext for storage.
 */
import * as assert from 'assert';
import * as vscode from 'vscode';
import { LearningTracker, LearningLevel, SpacedRepetitionRecord } from '../../learning/tracker';

/**
 * Creates a mock ExtensionContext with in-memory globalState.
 */
function createMockContext(): vscode.ExtensionContext {
  const storage = new Map<string, unknown>();

  return {
    globalState: {
      get<T>(key: string, defaultValue?: T): T {
        return storage.has(key) ? (storage.get(key) as T) : (defaultValue as T);
      },
      update(key: string, value: unknown): Thenable<void> {
        storage.set(key, value);
        return Promise.resolve();
      },
      keys(): readonly string[] {
        return Array.from(storage.keys());
      },
      setKeysForSync(): void {}
    },
    subscriptions: [],
    workspaceState: {} as vscode.Memento,
    extensionPath: '',
    extensionUri: vscode.Uri.parse('file:///mock'),
    environmentVariableCollection: {} as vscode.GlobalEnvironmentVariableCollection,
    storagePath: undefined,
    globalStoragePath: '',
    logPath: '',
    extensionMode: vscode.ExtensionMode.Test,
    storageUri: undefined,
    globalStorageUri: vscode.Uri.parse('file:///mock'),
    logUri: vscode.Uri.parse('file:///mock'),
    secrets: {} as vscode.SecretStorage,
    extension: {} as vscode.Extension<unknown>,
    languageModelAccessInformation: {} as vscode.LanguageModelAccessInformation,
    asAbsolutePath: (p: string) => p
  } as vscode.ExtensionContext;
}

/**
 * Tests for LearningTracker using SM-2 algorithm.
 * Covers usage recording, level progression, due reviews, and stats.
 * Uses a mock ExtensionContext for storage.
*/
suite('LearningTracker (SM-2)', () => {
  let tracker: LearningTracker;
  let mockContext: vscode.ExtensionContext;

  // Setup a fresh tracker before each test
  setup(() => {
    mockContext = createMockContext();
    tracker = new LearningTracker(mockContext);
  });

  suite('Initial State', () => {
    test('getLevel returns "new" for unknown shortcut', () => {
      const level = tracker.getLevel('unknown-shortcut');
      assert.strictEqual(level, 'new');
    });

    test('getRecord returns undefined for unknown shortcut', () => {
      const record = tracker.getRecord('unknown-shortcut');
      assert.strictEqual(record, undefined);
    });

    test('shouldShow returns true for unknown shortcut', () => {
      const show = tracker.shouldShow('unknown-shortcut');
      assert.strictEqual(show, true);
    });

    test('isMastered returns false for unknown shortcut', () => {
      const mastered = tracker.isMastered('unknown-shortcut');
      assert.strictEqual(mastered, false);
    });

    test('getDueForReview returns empty array initially', () => {
      const due = tracker.getDueForReview();
      assert.strictEqual(due.length, 0);
    });

    test('getStats returns empty state', () => {
      const stats = tracker.getStats();
      assert.strictEqual(stats.total, 0);
      assert.strictEqual(stats.mastered, 0);
      assert.strictEqual(stats.dueForReview, 0);
      assert.strictEqual(stats.byLevel.new, 0);
      assert.strictEqual(stats.byLevel.mastered, 0);
      assert.strictEqual(stats.recentlyUsed.length, 0);
    });
  });

  suite('Recording Usage', () => {
    test('recordUsage creates new record with SM-2 fields', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record, 'Record should exist');
      assert.strictEqual(record.id, 'test-shortcut');
      assert.strictEqual(record.totalUses, 1);
      assert.ok(record.easinessFactor >= 1.3, 'EF should be >= 1.3');
      assert.ok(record.interval >= 0, 'Interval should be set');
      assert.ok(record.nextReviewDue > 0, 'Next review should be set');
    });

    test('recordUsage increments totalUses', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.strictEqual(record.totalUses, 3);
    });

    test('recordUsage updates lastUsed timestamp', () => {
      const before = Date.now();
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      const after = Date.now();

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.ok(record.lastUsed >= before);
      assert.ok(record.lastUsed <= after);
    });

    test('recordUsage tracks review history', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.strictEqual(record.reviews.length, 2);
      assert.ok(record.reviews[0].quality >= 0);
      assert.ok(record.reviews[0].timestamp > 0);
    });

    test('multiple shortcuts tracked independently', () => {
      tracker.recordUsage('shortcut-a', 'keybinding', false);
      tracker.recordUsage('shortcut-a', 'keybinding', false);
      tracker.recordUsage('shortcut-b', 'keybinding', false);

      const recordA = tracker.getRecord('shortcut-a');
      const recordB = tracker.getRecord('shortcut-b');

      assert.ok(recordA);
      assert.ok(recordB);
      assert.strictEqual(recordA.totalUses, 2);
      assert.strictEqual(recordB.totalUses, 1);
    });
  });

  suite('Quality Inference', () => {
    test('keybinding without hint gives highest quality', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      // Quality 5 (perfect) increases EF
      assert.ok(record.easinessFactor >= 2.5, 'EF should increase or stay at 2.5');
    });

    test('keybinding with hint gives good quality', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', true);

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      // Quality 4 - slight EF adjustment
      assert.ok(record.easinessFactor >= 2.3);
    });

    test('palette usage gives lower quality', () => {
      tracker.recordUsage('test-shortcut', 'palette', false);

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      // Quality 2 (hard recall) decreases EF
      assert.ok(record.easinessFactor < 2.5);
    });

    test('codelens/hint click gives medium quality', () => {
      tracker.recordUsage('test-shortcut', 'codelens', false);

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      // Quality 3 - minimal EF change
      assert.ok(record.easinessFactor >= 2.3);
    });
  });

  suite('SM-2 Level Progression', () => {
    test('first use is learning level (interval = 1)', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      // interval = 1 → learning
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'learning');
    });

    test('successful recalls increase interval', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      const record1 = tracker.getRecord('test-shortcut');
      const interval1 = record1?.interval ?? 0;

      tracker.recordUsage('test-shortcut', 'keybinding', false);
      const record2 = tracker.getRecord('test-shortcut');
      const interval2 = record2?.interval ?? 0;

      assert.ok(interval2 > interval1, 'Interval should increase on success');
    });

    test('level stays learning until interval >= 7', () => {
      // rep 1: interval = 1
      // rep 2: interval = 2
      // rep 3: interval = 4
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.strictEqual(record.interval, 4);
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'learning');
    });

    test('level advances to familiar at interval >= 7', () => {
      // rep 1: interval = 1
      // rep 2: interval = 2
      // rep 3: interval = 4
      // rep 4: interval = 7
      for (let i = 0; i < 4; i++) {
        tracker.recordUsage('test-shortcut', 'keybinding', false);
      }

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.ok(record.interval >= 7, `Interval should be >= 7, got ${record.interval}`);
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'familiar');
    });

    test('level advances to known at interval >= 14', () => {
      // rep 5: interval ≈ 7 * 2.5 = 17
      for (let i = 0; i < 5; i++) {
        tracker.recordUsage('test-shortcut', 'keybinding', false);
      }

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.ok(record.interval >= 14, `Interval should be >= 14, got ${record.interval}`);
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'known');
    });

    test('level advances to mastered at interval >= 30', () => {
      // rep 6: interval ≈ 17 * 2.5 = 42
      for (let i = 0; i < 6; i++) {
        tracker.recordUsage('test-shortcut', 'keybinding', false);
      }

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.ok(record.interval >= 30, `Interval should be >= 30, got ${record.interval}`);
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'mastered');
    });

    test('failed recall resets repetitions', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      const before = tracker.getRecord('test-shortcut');
      assert.ok(before);
      assert.ok(before.repetitions >= 2);

      tracker.demote('test-shortcut');

      const after = tracker.getRecord('test-shortcut');
      assert.ok(after);
      assert.strictEqual(after.repetitions, 0, 'Repetitions should reset on failure');
      assert.strictEqual(after.interval, 1, 'Interval should reset to 1');
    });

    test('stats reflect level distribution', () => {
      // 2 uses → learning (interval = 2)
      tracker.recordUsage('shortcut-learning', 'keybinding', false);
      tracker.recordUsage('shortcut-learning', 'keybinding', false);

      // 4 uses → familiar (interval = 7)
      for (let i = 0; i < 4; i++) {
        tracker.recordUsage('shortcut-familiar', 'keybinding', false);
      }

      const stats = tracker.getStats();
      assert.strictEqual(stats.total, 2);
      assert.strictEqual(stats.byLevel.learning, 1);
      assert.strictEqual(stats.byLevel.familiar, 1);
    });

    test('isMastered returns true for high interval not due', () => {
      // 6 uses to reach mastered
      for (let i = 0; i < 6; i++) {
        tracker.recordUsage('master-this', 'keybinding', false);
      }

      const record = tracker.getRecord('master-this');
      assert.ok(record);
      assert.ok(record.interval >= 30, `Interval should be >= 30, got ${record.interval}`);
      assert.strictEqual(tracker.isMastered('master-this'), true);
    });
  });

  suite('Due for Review', () => {
    test('newly used shortcut is not immediately due', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      const due = tracker.getDueForReview();
      assert.strictEqual(due.length, 0);
    });

    test('shortcut becomes due when nextReviewDue passes', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      // Manually set nextReviewDue to the past
      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      record.nextReviewDue = Date.now() - 1000;

      // Need to save the modified record
      const storage = mockContext.globalState;
      const stored = storage.get<Record<string, SpacedRepetitionRecord>>('oukeyji.shortcutUsage.v2', {});
      stored['test-shortcut'] = record;
      storage.update('oukeyji.shortcutUsage.v2', stored);

      // Reload tracker
      const newTracker = new LearningTracker(mockContext);
      const due = newTracker.getDueForReview();

      assert.strictEqual(due.length, 1);
      assert.strictEqual(due[0].id, 'test-shortcut');
    });

    test('getDueForReview sorts by nextReviewDue', () => {
      // Create two shortcuts with different due times
      tracker.recordUsage('shortcut-a', 'keybinding', false);
      tracker.recordUsage('shortcut-b', 'keybinding', false);

      // Set due times (a is more overdue)
      const storage = mockContext.globalState;
      const stored = storage.get<Record<string, SpacedRepetitionRecord>>('oukeyji.shortcutUsage.v2', {});

      stored['shortcut-a'].nextReviewDue = Date.now() - 2000;
      stored['shortcut-b'].nextReviewDue = Date.now() - 1000;
      storage.update('oukeyji.shortcutUsage.v2', stored);

      const newTracker = new LearningTracker(mockContext);
      const due = newTracker.getDueForReview();

      assert.strictEqual(due.length, 2);
      assert.strictEqual(due[0].id, 'shortcut-a'); // More overdue first
    });
  });

  suite('Reset', () => {
    test('reset clears all records', () => {
      tracker.recordUsage('shortcut-a', 'keybinding', false);
      tracker.recordUsage('shortcut-b', 'keybinding', false);

      tracker.reset();

      const stats = tracker.getStats();
      assert.strictEqual(stats.total, 0);
      assert.strictEqual(tracker.getRecord('shortcut-a'), undefined);
      assert.strictEqual(tracker.getRecord('shortcut-b'), undefined);
    });

    test('resetShortcut clears single record', () => {
      tracker.recordUsage('shortcut-a', 'keybinding', false);
      tracker.recordUsage('shortcut-b', 'keybinding', false);

      tracker.resetShortcut('shortcut-a');

      assert.strictEqual(tracker.getRecord('shortcut-a'), undefined);
      assert.ok(tracker.getRecord('shortcut-b'), 'shortcut-b should still exist');
    });
  });

  suite('Demote', () => {
    test('demote resets interval to 1', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      const before = tracker.getRecord('test-shortcut');
      assert.ok(before);
      assert.ok(before.interval > 1);

      tracker.demote('test-shortcut');

      const after = tracker.getRecord('test-shortcut');
      assert.ok(after);
      assert.strictEqual(after.interval, 1);
    });

    test('demote resets repetitions to 0', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      tracker.demote('test-shortcut');

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.strictEqual(record.repetitions, 0);
    });

    test('demote does nothing for unknown shortcut', () => {
      assert.doesNotThrow(() => {
        tracker.demote('unknown');
      });
      assert.strictEqual(tracker.getRecord('unknown'), undefined);
    });

    test('demote drops mastered back to learning level', () => {
      // 6 uses to reach mastered
      for (let i = 0; i < 6; i++) {
        tracker.recordUsage('demote-test', 'keybinding', false);
      }
      assert.strictEqual(tracker.getLevel('demote-test'), 'mastered');

      tracker.demote('demote-test');

      // After demote: interval = 1, repetitions = 0 → 'learning'
      assert.strictEqual(tracker.getLevel('demote-test'), 'learning');
    });

    test('demote adds to review history', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      const before = tracker.getRecord('test-shortcut');
      const reviewsBefore = before?.reviews.length ?? 0;

      tracker.demote('test-shortcut');

      const after = tracker.getRecord('test-shortcut');
      assert.ok(after);
      assert.strictEqual(after.reviews.length, reviewsBefore + 1);
      assert.strictEqual(after.reviews[after.reviews.length - 1].quality, 0);
    });
  });

  suite('ShouldShow', () => {
    test('returns true for new shortcuts', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      assert.strictEqual(tracker.shouldShow('test-shortcut'), true);
    });

    test('returns true for due shortcuts even if mastered', () => {
      // Get to mastered
      for (let i = 0; i < 4; i++) {
        tracker.recordUsage('test-shortcut', 'keybinding', false);
      }

      // Force it to be due
      const storage = mockContext.globalState;
      const stored = storage.get<Record<string, SpacedRepetitionRecord>>('oukeyji.shortcutUsage.v2', {});
      stored['test-shortcut'].nextReviewDue = Date.now() - 1000;
      storage.update('oukeyji.shortcutUsage.v2', stored);

      const newTracker = new LearningTracker(mockContext);
      assert.strictEqual(newTracker.shouldShow('test-shortcut'), true);
    });

    test('returns false for mastered shortcuts not due', () => {
      // 6 uses to reach mastered
      for (let i = 0; i < 6; i++) {
        tracker.recordUsage('test-shortcut', 'keybinding', false);
      }

      assert.strictEqual(tracker.getLevel('test-shortcut'), 'mastered');
      assert.strictEqual(tracker.shouldShow('test-shortcut'), false);
    });
  });

  suite('Stats', () => {
    test('recentlyUsed sorted by lastUsed timestamp', () => {
      tracker.recordUsage('shortcut-a', 'keybinding', false);
      tracker.recordUsage('shortcut-b', 'keybinding', false);
      tracker.recordUsage('shortcut-c', 'keybinding', false);
      tracker.recordUsage('shortcut-a', 'keybinding', false); // Make 'a' most recent

      const stats = tracker.getStats();
      assert.strictEqual(stats.recentlyUsed.length, 3);
      assert.strictEqual(stats.recentlyUsed[0].id, 'shortcut-a');
    });

    test('recentlyUsed limited to 10', () => {
      for (let i = 0; i < 15; i++) {
        tracker.recordUsage(`shortcut-${i}`, 'keybinding', false);
      }

      const stats = tracker.getStats();
      assert.strictEqual(stats.recentlyUsed.length, 10);
    });

    test('dueForReview count is accurate', () => {
      tracker.recordUsage('shortcut-a', 'keybinding', false);
      tracker.recordUsage('shortcut-b', 'keybinding', false);

      // Make one due
      const storage = mockContext.globalState;
      const stored = storage.get<Record<string, SpacedRepetitionRecord>>('oukeyji.shortcutUsage.v2', {});
      stored['shortcut-a'].nextReviewDue = Date.now() - 1000;
      storage.update('oukeyji.shortcutUsage.v2', stored);

      const newTracker = new LearningTracker(mockContext);
      const stats = newTracker.getStats();

      assert.strictEqual(stats.dueForReview, 1);
    });

    test('streak calculated from consecutive successful reviews', () => {
      // Multiple successful reviews
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);

      const stats = tracker.getStats();
      const shortcut = stats.recentlyUsed.find(r => r.id === 'test-shortcut');
      assert.ok(shortcut);
      assert.strictEqual(shortcut.streak, 3);
    });

    test('streak resets on failed review', () => {
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.recordUsage('test-shortcut', 'keybinding', false);
      tracker.demote('test-shortcut'); // This is quality 0

      const stats = tracker.getStats();
      const shortcut = stats.recentlyUsed.find(r => r.id === 'test-shortcut');
      assert.ok(shortcut);
      assert.strictEqual(shortcut.streak, 0);
    });
  });

  suite('Persistence', () => {
    test('data persists across tracker instances', () => {
      tracker.recordUsage('persistent-shortcut', 'keybinding', false);
      tracker.recordUsage('persistent-shortcut', 'keybinding', false);

      const newTracker = new LearningTracker(mockContext);

      const record = newTracker.getRecord('persistent-shortcut');
      assert.ok(record, 'Record should persist');
      assert.strictEqual(record.totalUses, 2);
      assert.ok(record.interval > 0);
    });

    test('review history persists', () => {
      tracker.recordUsage('persistent-shortcut', 'keybinding', false);
      tracker.recordUsage('persistent-shortcut', 'palette', false);

      const newTracker = new LearningTracker(mockContext);

      const record = newTracker.getRecord('persistent-shortcut');
      assert.ok(record);
      assert.strictEqual(record.reviews.length, 2);
    });
  });

  suite('Edge Cases', () => {
    test('empty shortcut ID is handled', () => {
      tracker.recordUsage('', 'keybinding', false);
      const record = tracker.getRecord('');
      assert.ok(record, 'Should handle empty ID');
      assert.strictEqual(record.id, '');
    });

    test('special characters in shortcut ID', () => {
      const specialId = 'cmd:action.with-special_chars.123';
      tracker.recordUsage(specialId, 'keybinding', false);

      const record = tracker.getRecord(specialId);
      assert.ok(record);
      assert.strictEqual(record.id, specialId);
    });

    test('rapid consecutive usages update correctly', () => {
      for (let i = 0; i < 10; i++) {
        tracker.recordUsage('rapid-fire', 'keybinding', false);
      }

      const record = tracker.getRecord('rapid-fire');
      assert.ok(record);
      assert.strictEqual(record.totalUses, 10);
      assert.strictEqual(record.reviews.length, 10);
    });

    test('multiple resets have no side effects', () => {
      tracker.recordUsage('reset-multi', 'keybinding', false);
      tracker.reset();
      tracker.reset();
      tracker.reset();

      const stats = tracker.getStats();
      assert.strictEqual(stats.total, 0);
    });

    test('resetShortcut on non-existent shortcut is safe', () => {
      assert.doesNotThrow(() => {
        tracker.resetShortcut('does-not-exist');
      });
    });

    test('easiness factor never goes below 1.3', () => {
      // Multiple failures should not drop EF below minimum
      tracker.recordUsage('test-shortcut', 'palette', false);
      tracker.demote('test-shortcut');
      tracker.demote('test-shortcut');
      tracker.demote('test-shortcut');

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.ok(record.easinessFactor >= 1.3, `EF should be >= 1.3, got ${record.easinessFactor}`);
    });

    test('review history capped at 20 entries', () => {
      for (let i = 0; i < 25; i++) {
        tracker.recordUsage('history-test', 'keybinding', false);
      }

      const record = tracker.getRecord('history-test');
      assert.ok(record);
      assert.ok(record.reviews.length <= 20, 'Reviews should be capped at 20');
    });

    test('default source is keybinding', () => {
      // Test that single-arg recordUsage works
      tracker.recordUsage('test-shortcut');

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      // Quality 5 (perfect recall) → EF stays at or above 2.5
      assert.ok(record.easinessFactor >= 2.5);
    });
  });
});
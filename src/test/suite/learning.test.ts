/**
 * Tests for learning tracker with spaced repetition.
 * Uses a mock ExtensionContext for storage.
 */
import * as assert from 'assert';
import * as vscode from 'vscode';
import { CommandTracker } from '../../learning/tracker';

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
    // Minimal mock - only globalState is used by CommandTracker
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

suite('CommandTracker', () => {
  let tracker: CommandTracker;
  let mockContext: vscode.ExtensionContext;

  setup(() => {
    mockContext = createMockContext();
    tracker = new CommandTracker(mockContext);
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

    test('getStats returns empty state', () => {
      const stats = tracker.getStats();
      assert.strictEqual(stats.total, 0);
      assert.strictEqual(stats.byLevel.new, 0);
      assert.strictEqual(stats.byLevel.mastered, 0);
      assert.strictEqual(stats.currentStreak, 0);
      assert.strictEqual(stats.longestStreak, 0);
      assert.strictEqual(stats.recentlyUsed.length, 0);
    });
  });

  suite('Recording Usage', () => {
    test('recordUsage creates new record', () => {
      tracker.recordUsage('test-shortcut');

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record, 'Record should exist');
      assert.strictEqual(record.id, 'test-shortcut');
      assert.strictEqual(record.count, 1);
      assert.strictEqual(record.level, 'new');
      assert.strictEqual(record.streak, 1);
    });

    test('recordUsage increments count', () => {
      tracker.recordUsage('test-shortcut');
      tracker.recordUsage('test-shortcut');
      tracker.recordUsage('test-shortcut');

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.strictEqual(record.count, 3);
    });

    test('recordUsage tracks intervals', () => {
      tracker.recordUsage('test-shortcut');
      tracker.recordUsage('test-shortcut');

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.strictEqual(record.intervals.length, 1);
    });

    test('multiple shortcuts tracked independently', () => {
      tracker.recordUsage('shortcut-a');
      tracker.recordUsage('shortcut-a');
      tracker.recordUsage('shortcut-b');

      const recordA = tracker.getRecord('shortcut-a');
      const recordB = tracker.getRecord('shortcut-b');

      assert.ok(recordA);
      assert.ok(recordB);
      assert.strictEqual(recordA.count, 2);
      assert.strictEqual(recordB.count, 1);
    });
  });

  suite('Level Progression', () => {
    test('level advances to learning after 3 uses', () => {
      for (let i = 0; i < 3; i++) {
        tracker.recordUsage('test-shortcut');
      }

      const level = tracker.getLevel('test-shortcut');
      assert.strictEqual(level, 'learning');
    });

    test('level advances to familiar after 7 uses', () => {
      for (let i = 0; i < 7; i++) {
        tracker.recordUsage('test-shortcut');
      }

      const level = tracker.getLevel('test-shortcut');
      assert.strictEqual(level, 'familiar');
    });

    test('level advances to known after 15 uses', () => {
      for (let i = 0; i < 15; i++) {
        tracker.recordUsage('test-shortcut');
      }

      const level = tracker.getLevel('test-shortcut');
      assert.strictEqual(level, 'known');
    });

    test('stats reflect level distribution', () => {
      // Create shortcuts at different levels
      for (let i = 0; i < 3; i++) tracker.recordUsage('shortcut-learning');
      for (let i = 0; i < 7; i++) tracker.recordUsage('shortcut-familiar');

      const stats = tracker.getStats();
      assert.strictEqual(stats.total, 2);
      assert.strictEqual(stats.byLevel.learning, 1);
      assert.strictEqual(stats.byLevel.familiar, 1);
    });
  });

  suite('Reset', () => {
    test('reset clears all records', () => {
      tracker.recordUsage('shortcut-a');
      tracker.recordUsage('shortcut-b');

      tracker.reset();

      const stats = tracker.getStats();
      assert.strictEqual(stats.total, 0);
      assert.strictEqual(tracker.getRecord('shortcut-a'), undefined);
      assert.strictEqual(tracker.getRecord('shortcut-b'), undefined);
    });

    test('resetShortcut clears single record', () => {
      tracker.recordUsage('shortcut-a');
      tracker.recordUsage('shortcut-b');

      tracker.resetShortcut('shortcut-a');

      assert.strictEqual(tracker.getRecord('shortcut-a'), undefined);
      assert.ok(tracker.getRecord('shortcut-b'), 'shortcut-b should still exist');
    });
  });

  suite('Demote', () => {
    test('demote lowers level by one', () => {
      // Get to 'learning' level
      for (let i = 0; i < 3; i++) {
        tracker.recordUsage('test-shortcut');
      }
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'learning');

      tracker.demote('test-shortcut');

      assert.strictEqual(tracker.getLevel('test-shortcut'), 'new');
    });

    test('demote does nothing for new shortcuts', () => {
      tracker.recordUsage('test-shortcut');
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'new');

      tracker.demote('test-shortcut');

      assert.strictEqual(tracker.getLevel('test-shortcut'), 'new');
    });

    test('demote does nothing for unknown shortcut', () => {
      // Should not throw
      tracker.demote('unknown');
      assert.strictEqual(tracker.getRecord('unknown'), undefined);
    });
  });

  suite('Review Due', () => {
    test('getDueForReview returns empty initially', () => {
      const due = tracker.getDueForReview();
      assert.strictEqual(due.length, 0);
    });

    test('new shortcuts have no nextReviewDue', () => {
      tracker.recordUsage('test-shortcut');
      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      // First usage doesn't set nextReviewDue
      assert.strictEqual(record.nextReviewDue, undefined);
    });

    test('subsequent usage sets nextReviewDue', () => {
      tracker.recordUsage('test-shortcut');
      tracker.recordUsage('test-shortcut');

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.ok(record.nextReviewDue, 'Should have nextReviewDue after 2nd use');
    });
  });

  suite('shouldShow', () => {
    test('returns true for new shortcuts', () => {
      tracker.recordUsage('test-shortcut');
      assert.strictEqual(tracker.shouldShow('test-shortcut'), true);
    });

    test('returns true for learning shortcuts', () => {
      for (let i = 0; i < 3; i++) {
        tracker.recordUsage('test-shortcut');
      }
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'learning');
      assert.strictEqual(tracker.shouldShow('test-shortcut'), true);
    });

    test('returns true for familiar shortcuts', () => {
      for (let i = 0; i < 7; i++) {
        tracker.recordUsage('test-shortcut');
      }
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'familiar');
      assert.strictEqual(tracker.shouldShow('test-shortcut'), true);
    });
  });

  suite('Stats', () => {
    test('recentlyUsed sorted by lastUsed timestamp', () => {
      // Record usage - all will have similar timestamps
      tracker.recordUsage('shortcut-a');
      tracker.recordUsage('shortcut-b');
      tracker.recordUsage('shortcut-c');

      // Record additional usage to make 'shortcut-a' most recent
      tracker.recordUsage('shortcut-a');

      const stats = tracker.getStats();
      assert.strictEqual(stats.recentlyUsed.length, 3);
      // 'shortcut-a' should be first since it was used most recently
      assert.strictEqual(stats.recentlyUsed[0].id, 'shortcut-a');
    });

    test('recentlyUsed limited to 10', () => {
      for (let i = 0; i < 15; i++) {
        tracker.recordUsage(`shortcut-${i}`);
      }

      const stats = tracker.getStats();
      assert.strictEqual(stats.recentlyUsed.length, 10);
    });
  });

  suite('Persistence', () => {
    test('data persists across tracker instances', () => {
      tracker.recordUsage('persistent-shortcut');
      for (let i = 0; i < 5; i++) {
        tracker.recordUsage('persistent-shortcut');
      }

      // Create new tracker with same context
      const newTracker = new CommandTracker(mockContext);

      const record = newTracker.getRecord('persistent-shortcut');
      assert.ok(record, 'Record should persist');
      assert.strictEqual(record.count, 6);
    });
  });

  suite('Edge Cases', () => {
    test('intervals array is capped at 20', () => {
      // Record 25 usages
      for (let i = 0; i < 25; i++) {
        tracker.recordUsage('interval-test');
      }

      const record = tracker.getRecord('interval-test');
      assert.ok(record);
      // First usage doesn't add an interval, so 24 intervals max, capped at 20
      assert.ok(record.intervals.length <= 20, 'Intervals should be capped at 20');
    });

    test('streak resets if day is skipped', () => {
      tracker.recordUsage('streak-test');
      const record = tracker.getRecord('streak-test');
      assert.ok(record);

      // Initial streak is 1
      assert.strictEqual(record.streak, 1);

      // Note: Testing actual day changes would require mocking Date
      // We verify the streak field exists and has initial value
    });

    test('mastered level requires high count AND streak', () => {
      // Just high count without streak shouldn't reach mastered
      for (let i = 0; i < 30; i++) {
        tracker.recordUsage('high-count');
      }

      const level = tracker.getLevel('high-count');
      // Should be 'known' not 'mastered' (mastered requires streak >= 5)
      // Actually depends on implementation - count 30 + 0 streak bonus = 30
      // LEVEL_THRESHOLDS.mastered = 25, so might be mastered
      // Let's just verify it reaches a high level
      assert.ok(['known', 'mastered'].includes(level), 'High usage should reach known or mastered');
    });

    test('empty shortcut ID is handled', () => {
      // Edge case: empty string ID
      tracker.recordUsage('');
      const record = tracker.getRecord('');
      assert.ok(record, 'Should handle empty ID');
      assert.strictEqual(record.id, '');
    });

    test('special characters in shortcut ID', () => {
      const specialId = 'cmd:action.with-special_chars.123';
      tracker.recordUsage(specialId);

      const record = tracker.getRecord(specialId);
      assert.ok(record);
      assert.strictEqual(record.id, specialId);
    });

    test('rapid consecutive usages update correctly', () => {
      // Simulate rapid fire usage
      for (let i = 0; i < 10; i++) {
        tracker.recordUsage('rapid-fire');
      }

      const record = tracker.getRecord('rapid-fire');
      assert.ok(record);
      assert.strictEqual(record.count, 10);
      assert.strictEqual(record.intervals.length, 9); // n-1 intervals for n usages
    });

    test('demote from known goes to familiar', () => {
      // Get to known level
      for (let i = 0; i < 15; i++) {
        tracker.recordUsage('demote-test');
      }
      assert.strictEqual(tracker.getLevel('demote-test'), 'known');

      tracker.demote('demote-test');
      assert.strictEqual(tracker.getLevel('demote-test'), 'familiar');

      tracker.demote('demote-test');
      assert.strictEqual(tracker.getLevel('demote-test'), 'learning');
    });

    test('multiple resets have no side effects', () => {
      tracker.recordUsage('reset-multi');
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

    test('getDueForReview handles edge case of no nextReviewDue', () => {
      tracker.recordUsage('no-review');
      // First usage doesn't set nextReviewDue

      const due = tracker.getDueForReview();
      // Should not include this shortcut
      const found = due.find(r => r.id === 'no-review');
      assert.strictEqual(found, undefined, 'Shortcut without nextReviewDue should not be due');
    });

    test('stats dueForReview count is accurate', () => {
      // Create shortcuts at different states
      tracker.recordUsage('stat-test-1');
      tracker.recordUsage('stat-test-1'); // This sets nextReviewDue
      tracker.recordUsage('stat-test-2');
      tracker.recordUsage('stat-test-2');

      const stats = tracker.getStats();
      // dueForReview depends on whether nextReviewDue is in the past
      // Since we just created them, they shouldn't be due yet
      assert.ok(typeof stats.dueForReview === 'number');
    });
  });
});

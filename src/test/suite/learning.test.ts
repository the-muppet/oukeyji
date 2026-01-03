/**
 * Tests for LearningTracker.
 * Uses a mock ExtensionContext for storage.
 */
import * as assert from 'assert';
import * as vscode from 'vscode';
import { LearningTracker, LearningLevel } from '../../learning/tracker';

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

suite('LearningTracker', () => {
  let tracker: LearningTracker;
  let mockContext: vscode.ExtensionContext;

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

    test('getStats returns empty state', () => {
      const stats = tracker.getStats();
      assert.strictEqual(stats.total, 0);
      assert.strictEqual(stats.mastered, 0);
      assert.strictEqual(stats.byLevel.new, 0);
      assert.strictEqual(stats.byLevel.mastered, 0);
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

    test('recordUsage updates lastUsed timestamp', () => {
      const before = Date.now();
      tracker.recordUsage('test-shortcut');
      const after = Date.now();

      const record = tracker.getRecord('test-shortcut');
      assert.ok(record);
      assert.ok(record.lastUsed >= before);
      assert.ok(record.lastUsed <= after);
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
    test('level stays new until 3 uses', () => {
      tracker.recordUsage('test-shortcut');
      tracker.recordUsage('test-shortcut');
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'new');
    });

    test('level advances to learning at 3 uses', () => {
      for (let i = 0; i < 3; i++) {
        tracker.recordUsage('test-shortcut');
      }
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'learning');
    });

    test('level advances to familiar at 7 uses', () => {
      for (let i = 0; i < 7; i++) {
        tracker.recordUsage('test-shortcut');
      }
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'familiar');
    });

    test('level advances to known at 15 uses', () => {
      for (let i = 0; i < 15; i++) {
        tracker.recordUsage('test-shortcut');
      }
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'known');
    });

    test('level advances to mastered at 25 uses', () => {
      for (let i = 0; i < 25; i++) {
        tracker.recordUsage('test-shortcut');
      }
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'mastered');
    });

    test('stats reflect level distribution', () => {
      for (let i = 0; i < 3; i++) tracker.recordUsage('shortcut-learning');
      for (let i = 0; i < 7; i++) tracker.recordUsage('shortcut-familiar');

      const stats = tracker.getStats();
      assert.strictEqual(stats.total, 2);
      assert.strictEqual(stats.byLevel.learning, 1);
      assert.strictEqual(stats.byLevel.familiar, 1);
    });

    test('isMastered returns true only for mastered', () => {
      for (let i = 0; i < 25; i++) {
        tracker.recordUsage('master-this');
      }
      assert.strictEqual(tracker.isMastered('master-this'), true);

      for (let i = 0; i < 15; i++) {
        tracker.recordUsage('not-mastered');
      }
      assert.strictEqual(tracker.isMastered('not-mastered'), false);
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
      assert.doesNotThrow(() => {
        tracker.demote('unknown');
      });
      assert.strictEqual(tracker.getRecord('unknown'), undefined);
    });

    test('demote from known goes to familiar', () => {
      for (let i = 0; i < 15; i++) {
        tracker.recordUsage('demote-test');
      }
      assert.strictEqual(tracker.getLevel('demote-test'), 'known');

      tracker.demote('demote-test');
      assert.strictEqual(tracker.getLevel('demote-test'), 'familiar');

      tracker.demote('demote-test');
      assert.strictEqual(tracker.getLevel('demote-test'), 'learning');

      tracker.demote('demote-test');
      assert.strictEqual(tracker.getLevel('demote-test'), 'new');
    });

    test('demote from mastered goes to known', () => {
      for (let i = 0; i < 25; i++) {
        tracker.recordUsage('demote-master');
      }
      assert.strictEqual(tracker.getLevel('demote-master'), 'mastered');

      tracker.demote('demote-master');
      assert.strictEqual(tracker.getLevel('demote-master'), 'known');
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

    test('returns false for mastered shortcuts (with rotateGraduated enabled)', () => {
      for (let i = 0; i < 25; i++) {
        tracker.recordUsage('test-shortcut');
      }
      assert.strictEqual(tracker.getLevel('test-shortcut'), 'mastered');
      // Default config has rotateGraduated: true
      assert.strictEqual(tracker.shouldShow('test-shortcut'), false);
    });
  });

  suite('Stats', () => {
    test('recentlyUsed sorted by lastUsed timestamp', () => {
      tracker.recordUsage('shortcut-a');
      tracker.recordUsage('shortcut-b');
      tracker.recordUsage('shortcut-c');
      tracker.recordUsage('shortcut-a'); // Make 'a' most recent

      const stats = tracker.getStats();
      assert.strictEqual(stats.recentlyUsed.length, 3);
      assert.strictEqual(stats.recentlyUsed[0].id, 'shortcut-a');
    });

    test('recentlyUsed limited to 10', () => {
      for (let i = 0; i < 15; i++) {
        tracker.recordUsage(`shortcut-${i}`);
      }

      const stats = tracker.getStats();
      assert.strictEqual(stats.recentlyUsed.length, 10);
    });

    test('mastered count is accurate', () => {
      for (let i = 0; i < 25; i++) {
        tracker.recordUsage('mastered-1');
      }
      for (let i = 0; i < 25; i++) {
        tracker.recordUsage('mastered-2');
      }
      for (let i = 0; i < 10; i++) {
        tracker.recordUsage('not-mastered');
      }

      const stats = tracker.getStats();
      assert.strictEqual(stats.mastered, 2);
      assert.strictEqual(stats.total, 3);
    });
  });

  suite('Persistence', () => {
    test('data persists across tracker instances', () => {
      tracker.recordUsage('persistent-shortcut');
      for (let i = 0; i < 5; i++) {
        tracker.recordUsage('persistent-shortcut');
      }

      const newTracker = new LearningTracker(mockContext);

      const record = newTracker.getRecord('persistent-shortcut');
      assert.ok(record, 'Record should persist');
      assert.strictEqual(record.count, 6);
    });
  });

  suite('Edge Cases', () => {
    test('empty shortcut ID is handled', () => {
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
      for (let i = 0; i < 10; i++) {
        tracker.recordUsage('rapid-fire');
      }

      const record = tracker.getRecord('rapid-fire');
      assert.ok(record);
      assert.strictEqual(record.count, 10);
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

    test('streak starts at 1 on first use', () => {
      tracker.recordUsage('streak-test');
      const record = tracker.getRecord('streak-test');
      assert.ok(record);
      assert.strictEqual(record.streak, 1);
    });

    test('same-day usage does not increment streak', () => {
      tracker.recordUsage('streak-test');
      tracker.recordUsage('streak-test');
      tracker.recordUsage('streak-test');

      const record = tracker.getRecord('streak-test');
      assert.ok(record);
      // All same day, streak should still be 1
      assert.strictEqual(record.streak, 1);
    });
  });
});
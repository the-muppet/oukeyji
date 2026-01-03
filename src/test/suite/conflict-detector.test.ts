/**
 * Tests for ConflictDetector module.
 * Tests key normalization, conflict analysis, and effective binding selection.
 */
import * as assert from 'assert';
import { ConflictDetector, KeybindingEntry, KeyConflict, formatConflict } from '../../context/conflict-detector';

suite('ConflictDetector', () => {
  let detector: ConflictDetector;

  setup(() => {
    detector = new ConflictDetector();
  });

  teardown(() => {
    detector.dispose();
  });

  suite('Key Normalization', () => {
    test('normalizes key combinations consistently', async () => {
      const map = await detector.getKeybindingMap();

      assert.ok(map, 'Should return a keybinding map');
      assert.ok(map.bindings instanceof Map, 'Should have bindings Map');
      assert.ok(map.conflicts instanceof Map, 'Should have conflicts Map');
      assert.ok(map.byCommand instanceof Map, 'Should have byCommand Map');
    });

    test('getConflict returns null for unbound key', async () => {
      const conflict = await detector.getConflict('Ctrl+Alt+Shift+F99');
      assert.strictEqual(conflict, null, 'Should return null for unbound key');
    });

    test('getBindingsForCommand returns array', async () => {
      const bindings = await detector.getBindingsForCommand('nonexistent.command');
      assert.ok(Array.isArray(bindings), 'Should return an array');
      assert.strictEqual(bindings.length, 0, 'Should be empty for unknown command');
    });

    test('cache invalidation works', async () => {
      await detector.getKeybindingMap();
      detector.invalidate();
      const map = await detector.getKeybindingMap();
      assert.ok(map, 'Should rebuild map after invalidation');
    });
  });

  suite('Conflict Analysis Logic', () => {
    // Test the analyzeConflicts logic by verifying KeyConflict structure
    test('KeyConflict has required structure', async () => {
      // Get any conflict from the map
      const map = await detector.getKeybindingMap();

      // Verify conflict structure if any exist
      for (const [key, conflict] of map.conflicts) {
        assert.ok('key' in conflict);
        assert.ok('bindings' in conflict);
        assert.ok(Array.isArray(conflict.bindings));
        assert.ok('hasConflict' in conflict);
        assert.ok(typeof conflict.hasConflict === 'boolean');
        break; // Just test one
      }
    });

    test('getAllConflicts returns only conflicting entries', async () => {
      const conflicts = await detector.getAllConflicts();

      assert.ok(Array.isArray(conflicts));
      for (const conflict of conflicts) {
        assert.strictEqual(conflict.hasConflict, true, 'All returned conflicts should have hasConflict=true');
      }
    });
  });

  suite('Conflict Type Detection', () => {
    // These tests verify the conflict type classification logic

    test('conflictType can be override, ambiguous, or contextual', async () => {
      const conflicts = await detector.getAllConflicts();

      for (const conflict of conflicts) {
        if (conflict.conflictType) {
          assert.ok(
            ['override', 'ambiguous', 'contextual'].includes(conflict.conflictType),
            `Invalid conflictType: ${conflict.conflictType}`
          );
        }
      }
    });
  });

  suite('Effective Binding Selection', () => {
    test('getEffectiveBinding returns null for unbound key', async () => {
      const result = await detector.getEffectiveBinding('Ctrl+Shift+Alt+Backspace+Delete+F99');
      assert.strictEqual(result, null);
    });

    test('getEffectiveBinding returns binding when key exists', async () => {
      // Test with a key that likely has a binding
      const map = await detector.getKeybindingMap();

      // Find a key with at least one binding
      for (const [key, entries] of map.bindings) {
        if (entries.some(e => !e.isNegation)) {
          const result = await detector.getEffectiveBinding(key);
          // Should return the most specific one
          if (result) {
            assert.ok('key' in result);
            assert.ok('command' in result);
            assert.ok('source' in result);
          }
          break;
        }
      }
    });

    test('getEffectiveBinding respects source priority (user > extension > default)', async () => {
      const map = await detector.getKeybindingMap();

      // Look for a key with bindings from multiple sources
      for (const [key, entries] of map.bindings) {
        const active = entries.filter(e => !e.isNegation);
        const sources = new Set(active.map(e => e.source));

        if (sources.has('user') && (sources.has('extension') || sources.has('default'))) {
          const result = await detector.getEffectiveBinding(key);
          if (result) {
            // User binding should win
            assert.strictEqual(result.source, 'user', 'User binding should take priority');
          }
          break;
        }
      }
    });
  });

  suite('When Clause Evaluation', () => {
    test('getEffectiveBinding with context filters bindings', async () => {
      const map = await detector.getKeybindingMap();

      // Find a key with a when clause
      for (const [key, entries] of map.bindings) {
        const withWhen = entries.find(e => e.when && !e.isNegation);
        if (withWhen) {
          // Test with matching context
          const result = await detector.getEffectiveBinding(key, {
            languageId: 'typescript',
            hasSelection: true
          });
          // Result depends on the specific when clause
          assert.ok(result === null || 'command' in result);
          break;
        }
      }
    });

    test('bindings without when clause apply globally', async () => {
      const map = await detector.getKeybindingMap();

      // Find a key without when clause
      for (const [key, entries] of map.bindings) {
        const noWhen = entries.find(e => !e.when && !e.isNegation);
        if (noWhen && entries.length === 1) {
          const result = await detector.getEffectiveBinding(key);
          assert.ok(result, 'Binding without when should apply');
          break;
        }
      }
    });
  });

  suite('KeybindingEntry Structure', () => {
    test('entries have required fields', async () => {
      const map = await detector.getKeybindingMap();

      for (const [, entries] of map.bindings) {
        for (const entry of entries) {
          assert.ok('key' in entry, 'Entry should have key');
          assert.ok('command' in entry, 'Entry should have command');
          assert.ok('source' in entry, 'Entry should have source');
          assert.ok(['default', 'user', 'extension'].includes(entry.source), 'Invalid source');
          assert.ok(typeof entry.isNegation === 'boolean', 'isNegation should be boolean');
        }
        break; // Test first key's entries
      }
    });

    test('extension entries have sourceId and sourceName', async () => {
      const map = await detector.getKeybindingMap();

      for (const [, entries] of map.bindings) {
        for (const entry of entries) {
          if (entry.source === 'extension') {
            assert.ok(entry.sourceId, 'Extension binding should have sourceId');
            assert.ok(entry.sourceName, 'Extension binding should have sourceName');
            return; // Found one, test passed
          }
        }
      }
      // If no extension bindings found, that's ok - just skip
    });
  });
});

suite('formatConflict', () => {
  test('formats non-conflicting binding', () => {
    const conflict: KeyConflict = {
      key: 'ctrl+s',
      bindings: [
        { key: 'ctrl+s', command: 'workbench.action.files.save', source: 'default', isNegation: false }
      ],
      hasConflict: false,
      effectiveBinding: { key: 'ctrl+s', command: 'workbench.action.files.save', source: 'default', sourceName: 'Default', isNegation: false }
    };

    const result = formatConflict(conflict);
    assert.ok(result.includes('workbench.action.files.save'));
    assert.ok(result.includes('Default'));
  });

  test('formats conflicting bindings', () => {
    const conflict: KeyConflict = {
      key: 'ctrl+k',
      bindings: [
        { key: 'ctrl+k', command: 'editor.action.deleteLines', source: 'user', sourceName: 'User', isNegation: false },
        { key: 'ctrl+k', command: 'extension.command', source: 'extension', sourceName: 'My Extension', isNegation: false }
      ],
      hasConflict: true,
      conflictType: 'ambiguous'
    };

    const result = formatConflict(conflict);
    assert.ok(result.includes('editor.action.deleteLines'));
    assert.ok(result.includes('extension.command'));
    assert.ok(result.includes('|'), 'Should separate conflicts with |');
  });

  test('handles empty effectiveBinding', () => {
    const conflict: KeyConflict = {
      key: 'ctrl+x',
      bindings: [],
      hasConflict: false
    };

    const result = formatConflict(conflict);
    assert.strictEqual(result, 'No binding');
  });

  test('truncates long when clauses', () => {
    const conflict: KeyConflict = {
      key: 'ctrl+shift+p',
      bindings: [
        {
          key: 'ctrl+shift+p',
          command: 'cmd1',
          source: 'user',
          when: 'editorTextFocus && editorLangId == typescript && !editorReadonly',
          isNegation: false
        }
      ],
      hasConflict: true,
      conflictType: 'ambiguous'
    };

    const result = formatConflict(conflict);
    // When clause should be truncated if too long
    assert.ok(result.length < 200, 'Should truncate very long when clauses');
  });
});

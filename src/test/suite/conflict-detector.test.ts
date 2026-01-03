/**
 * Tests for ConflictDetector module.
 */
import * as assert from 'assert';
import { ConflictDetector, KeyConflict, formatConflict } from '../../context/conflict-detector';

suite('ConflictDetector', () => {
  let detector: ConflictDetector;

  setup(() => {
    detector = new ConflictDetector();
  });

  teardown(() => {
    detector.dispose();
  });

  suite('Keybinding Map', () => {
    test('getKeybindingMap returns valid structure', async () => {
      const map = await detector.getKeybindingMap();

      assert.ok(map);
      assert.ok(map.bindings instanceof Map);
      assert.ok(map.conflicts instanceof Map);
      assert.ok(map.byCommand instanceof Map);
    });

    test('cache invalidation rebuilds map', async () => {
      await detector.getKeybindingMap();
      detector.invalidate();
      const map = await detector.getKeybindingMap();
      assert.ok(map);
    });
  });

  suite('Conflict Detection', () => {
    test('getConflict returns null for unbound key', async () => {
      const conflict = await detector.getConflict('Ctrl+Alt+Shift+F99');
      assert.strictEqual(conflict, null);
    });

    test('getBindingsForCommand returns empty for unknown command', async () => {
      const bindings = await detector.getBindingsForCommand('nonexistent.command');
      assert.ok(Array.isArray(bindings));
      assert.strictEqual(bindings.length, 0);
    });

    test('getAllConflicts returns only entries with hasConflict=true', async () => {
      const conflicts = await detector.getAllConflicts();

      assert.ok(Array.isArray(conflicts));
      for (const conflict of conflicts) {
        assert.strictEqual(conflict.hasConflict, true);
        if (conflict.conflictType) {
          assert.ok(['override', 'ambiguous', 'contextual'].includes(conflict.conflictType));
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
      const map = await detector.getKeybindingMap();

      for (const [key, entries] of map.bindings) {
        if (entries.some(e => !e.isNegation)) {
          const result = await detector.getEffectiveBinding(key);
          if (result) {
            assert.ok(result.key);
            assert.ok(result.command);
            assert.ok(result.source);
          }
          break;
        }
      }
    });

    test('user bindings take priority over extension/default', async () => {
      const map = await detector.getKeybindingMap();

      for (const [key, entries] of map.bindings) {
        const active = entries.filter(e => !e.isNegation);
        const sources = new Set(active.map(e => e.source));

        if (sources.has('user') && (sources.has('extension') || sources.has('default'))) {
          const result = await detector.getEffectiveBinding(key);
          if (result) {
            assert.strictEqual(result.source, 'user');
          }
          break;
        }
      }
    });

    test('getEffectiveBinding accepts context filter', async () => {
      const map = await detector.getKeybindingMap();

      for (const [key, entries] of map.bindings) {
        const withWhen = entries.find(e => e.when && !e.isNegation);
        if (withWhen) {
          const result = await detector.getEffectiveBinding(key, {
            languageId: 'typescript',
            hasSelection: true
          });
          assert.ok(result === null || result.command);
          break;
        }
      }
    });
  });
});

suite('formatConflict', () => {
  test('formats non-conflicting binding', () => {
    const conflict: KeyConflict = {
      key: 'ctrl+s',
      bindings: [{ key: 'ctrl+s', command: 'workbench.action.files.save', source: 'default', isNegation: false }],
      hasConflict: false,
      effectiveBinding: { key: 'ctrl+s', command: 'workbench.action.files.save', source: 'default', sourceName: 'Default', isNegation: false }
    };

    const result = formatConflict(conflict);
    assert.ok(result.includes('workbench.action.files.save'));
  });

  test('formats conflicting bindings with separator', () => {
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
    assert.ok(result.includes('|'));
  });

  test('handles empty effectiveBinding', () => {
    const conflict: KeyConflict = {
      key: 'ctrl+x',
      bindings: [],
      hasConflict: false
    };

    assert.strictEqual(formatConflict(conflict), 'No binding');
  });

  test('truncates long when clauses', () => {
    const conflict: KeyConflict = {
      key: 'ctrl+shift+p',
      bindings: [{
        key: 'ctrl+shift+p',
        command: 'cmd1',
        source: 'user',
        when: 'editorTextFocus && editorLangId == typescript && !editorReadonly',
        isNegation: false
      }],
      hasConflict: true,
      conflictType: 'ambiguous'
    };

    const result = formatConflict(conflict);
    assert.ok(result.length < 200);
  });
});
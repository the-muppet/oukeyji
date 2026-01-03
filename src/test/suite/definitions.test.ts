/**
 * Tests for shortcut definitions module.
 */
import * as assert from 'assert';
import { shortcuts, getShortcutsForContexts, ContextType } from '../../shortcuts/definitions';

suite('Shortcut Definitions', () => {
  test('shortcuts array is not empty', () => {
    assert.ok(shortcuts.length > 0, 'Should have built-in shortcuts');
  });

  test('all shortcuts have required fields', () => {
    for (const s of shortcuts) {
      assert.ok(s.id, `Shortcut missing id`);
      assert.ok(s.keys, `Shortcut ${s.id} missing keys`);
      assert.ok(s.description, `Shortcut ${s.id} missing description`);
      assert.ok(s.command, `Shortcut ${s.id} missing command`);
      assert.ok(s.contexts.length > 0, `Shortcut ${s.id} has no contexts`);
      assert.ok(typeof s.priority === 'number', `Shortcut ${s.id} missing priority`);
    }
  });

  test('shortcut IDs are unique', () => {
    const ids = new Set<string>();
    for (const s of shortcuts) {
      assert.ok(!ids.has(s.id), `Duplicate shortcut ID: ${s.id}`);
      ids.add(s.id);
    }
  });

  test('getShortcutsForContexts returns matches for symbol context', () => {
    const contexts: ContextType[] = ['symbol', 'symbol-reference'];
    const result = getShortcutsForContexts(contexts, 5);

    assert.ok(result.length > 0, 'Should return shortcuts for symbol context');
    assert.ok(result.length <= 5, 'Should respect maxCount');
  });

  test('getShortcutsForContexts returns matches for selection context', () => {
    const contexts: ContextType[] = ['selection-word'];
    const result = getShortcutsForContexts(contexts, 3);

    assert.ok(result.length > 0, 'Should return shortcuts for selection context');

    // Check that Ctrl+D (add-selection-next) is included
    const hasAddNext = result.some(s => s.id === 'add-selection-next');
    assert.ok(hasAddNext, 'Should include add-selection-next for selection-word');
  });

  test('getShortcutsForContexts returns matches for diagnostic context', () => {
    const contexts: ContextType[] = ['diagnostic'];
    const result = getShortcutsForContexts(contexts, 3);

    assert.ok(result.length > 0, 'Should return shortcuts for diagnostic context');

    // Check that quick-fix is included
    const hasQuickFix = result.some(s => s.id === 'quick-fix');
    assert.ok(hasQuickFix, 'Should include quick-fix for diagnostic');
  });

  test('getShortcutsForContexts returns empty for unknown context', () => {
    const contexts: ContextType[] = ['lang-nonexistent' as ContextType];
    const result = getShortcutsForContexts(contexts, 3);

    // Should return nothing since no shortcuts match this context
    assert.strictEqual(result.length, 0, 'Should return empty for unknown context');
  });

  test('definition vs reference shortcuts are context-aware', () => {
    // On definition site, should suggest find-references
    const defContexts: ContextType[] = ['symbol', 'symbol-definition'];
    const defResult = getShortcutsForContexts(defContexts, 5);
    const hasRefs = defResult.some(s => s.id === 'find-references');
    assert.ok(hasRefs, 'Should suggest find-references when on definition');

    // On reference site, should suggest goto-definition
    const refContexts: ContextType[] = ['symbol', 'symbol-reference'];
    const refResult = getShortcutsForContexts(refContexts, 5);
    const hasDef = refResult.some(s => s.id === 'goto-definition');
    assert.ok(hasDef, 'Should suggest goto-definition when on reference');
  });
});

/**
 * Tests for shortcut definitions module.
 */
import * as assert from 'assert';
import { shortcuts, getShortcutsForContexts, ContextType } from '../../shortcuts/definitions';

suite('Shortcut Definitions', () => {
  test('all shortcuts have required fields and unique IDs', () => {
    const ids = new Set<string>();
    for (const s of shortcuts) {
      assert.ok(s.id, 'Shortcut missing id');
      assert.ok(s.keys, `Shortcut ${s.id} missing keys`);
      assert.ok(s.description, `Shortcut ${s.id} missing description`);
      assert.ok(s.command, `Shortcut ${s.id} missing command`);
      assert.ok(s.contexts.length > 0, `Shortcut ${s.id} has no contexts`);
      assert.strictEqual(typeof s.priority, 'number', `Shortcut ${s.id} missing priority`);
      assert.ok(!ids.has(s.id), `Duplicate shortcut ID: ${s.id}`);
      ids.add(s.id);
    }
  });

  test('getShortcutsForContexts returns matches for symbol context', () => {
    const contexts: ContextType[] = ['symbol', 'symbol-reference'];
    const result = getShortcutsForContexts(contexts, 5);

    assert.ok(result.length > 0);
    assert.ok(result.length <= 5);
  });

  test('getShortcutsForContexts returns matches for selection context', () => {
    const contexts: ContextType[] = ['selection-word'];
    const result = getShortcutsForContexts(contexts, 3);

    assert.ok(result.length > 0);
    const hasAddNext = result.some(s => s.id === 'add-selection-next');
    assert.ok(hasAddNext, 'Should include add-selection-next for selection-word');
  });

  test('getShortcutsForContexts returns matches for diagnostic context', () => {
    const contexts: ContextType[] = ['diagnostic'];
    const result = getShortcutsForContexts(contexts, 3);

    assert.ok(result.length > 0);
    const hasQuickFix = result.some(s => s.id === 'quick-fix');
    assert.ok(hasQuickFix, 'Should include quick-fix for diagnostic');
  });

  test('getShortcutsForContexts returns empty for unknown context', () => {
    const contexts: ContextType[] = ['lang-nonexistent' as ContextType];
    const result = getShortcutsForContexts(contexts, 3);
    assert.strictEqual(result.length, 0);
  });

  test('definition vs reference shortcuts are context-aware', () => {
    const defContexts: ContextType[] = ['symbol', 'symbol-definition'];
    const defResult = getShortcutsForContexts(defContexts, 5);
    assert.ok(defResult.some(s => s.id === 'find-references'), 'Should suggest find-references on definition');

    const refContexts: ContextType[] = ['symbol', 'symbol-reference'];
    const refResult = getShortcutsForContexts(refContexts, 5);
    assert.ok(refResult.some(s => s.id === 'goto-definition'), 'Should suggest goto-definition on reference');
  });
});
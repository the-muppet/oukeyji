/**
 * Tests for CodeLens hint provider.
 */
import * as assert from 'assert';
import * as vscode from 'vscode';
import { HintCodeLensProvider } from '../../ui/codelens';
import { ShortcutDefinition } from '../../shortcuts/definitions';

suite('HintCodeLensProvider', () => {
  let provider: HintCodeLensProvider;

  const mockShortcuts: ShortcutDefinition[] = [
    { id: 'test-1', keys: 'Ctrl+T', description: 'Test 1', command: 'test.cmd1', contexts: ['symbol'], priority: 100, category: 'navigation' },
    { id: 'test-2', keys: 'Ctrl+Shift+T', description: 'Test 2', command: 'test.cmd2', contexts: ['symbol'], priority: 90, category: 'refactor' },
    { id: 'test-3', keys: 'Alt+T', description: 'Test 3', command: 'test.cmd3', contexts: ['selection'], priority: 80, category: 'selection' },
    { id: 'test-4', keys: 'Ctrl+Alt+T', description: 'Test 4', command: 'test.cmd4', contexts: ['symbol'], priority: 70, category: 'navigation' },
    { id: 'test-5', keys: 'Ctrl+Shift+Alt+T', description: 'Test 5', command: 'test.cmd5', contexts: ['symbol'], priority: 60, category: 'navigation' }
  ];

  setup(() => {
    provider = new HintCodeLensProvider();
  });

  teardown(() => {
    provider.dispose();
  });

  suite('Enable/Disable', () => {
    test('starts disabled, toggle alternates state', () => {
      assert.strictEqual(provider.isEnabled(), false);
      provider.toggle();
      assert.strictEqual(provider.isEnabled(), true);
      provider.toggle();
      assert.strictEqual(provider.isEnabled(), false);
    });

    test('enable/disable methods work', () => {
      provider.enable();
      assert.strictEqual(provider.isEnabled(), true);
      provider.disable();
      assert.strictEqual(provider.isEnabled(), false);
    });
  });

  suite('Display Styles', () => {
    test('cycles through all styles', () => {
      assert.strictEqual(provider.getStyle(), 'compact');
      provider.setStyle('expanded');
      assert.strictEqual(provider.getStyle(), 'expanded');
      provider.setStyle('individual');
      assert.strictEqual(provider.getStyle(), 'individual');
      provider.setStyle('compact');
      assert.strictEqual(provider.getStyle(), 'compact');
    });
  });

  suite('Event Emitter', () => {
    test('onDidChangeCodeLenses fires on state changes', () => {
      let fireCount = 0;
      const disposable = provider.onDidChangeCodeLenses(() => fireCount++);

      provider.clear();
      provider.enable();
      provider.disable();
      provider.toggle();
      provider.setStyle('expanded');

      assert.strictEqual(fireCount, 5);
      disposable.dispose();
    });
  });

  suite('provideCodeLenses', () => {
    test('returns empty when disabled or no suggestions', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content',
        language: 'plaintext'
      });

      // Disabled by default
      assert.strictEqual(provider.provideCodeLenses(doc).length, 0);

      // Enabled but no update called
      provider.enable();
      assert.strictEqual(provider.provideCodeLenses(doc).length, 0);
    });
  });

  suite('CodeLens with live editor', () => {
    test('returns lenses when enabled with suggestions', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content\nline 2',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      provider.enable();
      provider.update(mockShortcuts, editor);

      const lenses = provider.provideCodeLenses(doc);
      assert.ok(lenses.length > 0);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('clear removes all lenses', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      provider.enable();
      provider.update(mockShortcuts, editor);
      assert.ok(provider.provideCodeLenses(doc).length > 0);

      provider.clear();
      assert.strictEqual(provider.provideCodeLenses(doc).length, 0);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('styles produce different lens counts', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      provider.enable();
      provider.update(mockShortcuts, editor);

      provider.setStyle('compact');
      const compactCount = provider.provideCodeLenses(doc).length;
      assert.strictEqual(compactCount, 1, 'Compact: 1 lens');

      provider.setStyle('expanded');
      const expandedCount = provider.provideCodeLenses(doc).length;
      assert.ok(expandedCount > 1 && expandedCount <= 5, 'Expanded: 2-5 lenses');

      provider.setStyle('individual');
      const individualCount = provider.provideCodeLenses(doc).length;
      assert.strictEqual(individualCount, 5, 'Individual: 5 lenses (capped)');

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('returns empty for non-matching document', async () => {
      const doc1 = await vscode.workspace.openTextDocument({ content: 'doc 1', language: 'plaintext' });
      const doc2 = await vscode.workspace.openTextDocument({ content: 'doc 2', language: 'plaintext' });

      const editor1 = await vscode.window.showTextDocument(doc1);
      provider.enable();
      provider.update(mockShortcuts, editor1);

      assert.strictEqual(provider.provideCodeLenses(doc2).length, 0);

      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    });
  });
});
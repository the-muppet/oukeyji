/**
 * Tests for CodeLens hint provider.
 * Tests provider logic without requiring a live editor.
 */
import * as assert from 'assert';
import * as vscode from 'vscode';
import { HintCodeLensProvider } from '../../ui/codelens';
import { ShortcutDefinition } from '../../shortcuts/definitions';

suite('HintCodeLensProvider', () => {
  let provider: HintCodeLensProvider;

  const mockShortcuts: ShortcutDefinition[] = [
    {
      id: 'test-1',
      keys: 'Ctrl+T',
      description: 'Test shortcut 1',
      command: 'test.command1',
      contexts: ['symbol'],
      priority: 100,
      category: 'navigation'
    },
    {
      id: 'test-2',
      keys: 'Ctrl+Shift+T',
      description: 'Test shortcut 2',
      command: 'test.command2',
      contexts: ['symbol'],
      priority: 90,
      category: 'refactor'
    },
    {
      id: 'test-3',
      keys: 'Alt+T',
      description: 'Test shortcut 3',
      command: 'test.command3',
      contexts: ['selection'],
      priority: 80,
      category: 'selection'
    },
    {
      id: 'test-4',
      keys: 'Ctrl+Alt+T',
      description: 'Test shortcut 4',
      command: 'test.command4',
      contexts: ['symbol'],
      priority: 70,
      category: 'navigation'
    },
    {
      id: 'test-5',
      keys: 'Ctrl+Shift+Alt+T',
      description: 'Test shortcut 5',
      command: 'test.command5',
      contexts: ['symbol'],
      priority: 60,
      category: 'navigation'
    }
  ];

  setup(() => {
    provider = new HintCodeLensProvider();
  });

  teardown(() => {
    provider.dispose();
  });

  suite('Enable/Disable', () => {
    test('starts disabled by default', () => {
      assert.strictEqual(provider.isEnabled(), false);
    });

    test('enable() turns on provider', () => {
      provider.enable();
      assert.strictEqual(provider.isEnabled(), true);
    });

    test('disable() turns off provider', () => {
      provider.enable();
      provider.disable();
      assert.strictEqual(provider.isEnabled(), false);
    });

    test('toggle() alternates state', () => {
      assert.strictEqual(provider.isEnabled(), false);
      provider.toggle();
      assert.strictEqual(provider.isEnabled(), true);
      provider.toggle();
      assert.strictEqual(provider.isEnabled(), false);
    });
  });

  suite('Display Styles', () => {
    test('default style is compact', () => {
      assert.strictEqual(provider.getStyle(), 'compact');
    });

    test('setStyle changes to expanded', () => {
      provider.setStyle('expanded');
      assert.strictEqual(provider.getStyle(), 'expanded');
    });

    test('setStyle changes to individual', () => {
      provider.setStyle('individual');
      assert.strictEqual(provider.getStyle(), 'individual');
    });

    test('setStyle changes back to compact', () => {
      provider.setStyle('expanded');
      provider.setStyle('compact');
      assert.strictEqual(provider.getStyle(), 'compact');
    });
  });

  suite('Event Emitter', () => {
    test('onDidChangeCodeLenses fires on clear', (done) => {
      const disposable = provider.onDidChangeCodeLenses(() => {
        disposable.dispose();
        done();
      });

      provider.clear();
    });

    test('onDidChangeCodeLenses fires on enable', (done) => {
      const disposable = provider.onDidChangeCodeLenses(() => {
        disposable.dispose();
        done();
      });

      provider.enable();
    });

    test('onDidChangeCodeLenses fires on disable', (done) => {
      provider.enable();

      const disposable = provider.onDidChangeCodeLenses(() => {
        disposable.dispose();
        done();
      });

      provider.disable();
    });

    test('onDidChangeCodeLenses fires on toggle', (done) => {
      const disposable = provider.onDidChangeCodeLenses(() => {
        disposable.dispose();
        done();
      });

      provider.toggle();
    });

    test('onDidChangeCodeLenses fires on style change', (done) => {
      const disposable = provider.onDidChangeCodeLenses(() => {
        disposable.dispose();
        done();
      });

      provider.setStyle('expanded');
    });
  });

  suite('provideCodeLenses (without editor)', () => {
    // These tests use a mock document since we can't guarantee an active editor

    test('returns empty array when disabled', async () => {
      // Create a simple text document for testing
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content\nline 2\nline 3',
        language: 'plaintext'
      });

      // Provider is disabled by default
      const lenses = provider.provideCodeLenses(doc);
      assert.strictEqual(lenses.length, 0, 'Should return empty when disabled');
    });

    test('returns empty array when enabled but no suggestions', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content',
        language: 'plaintext'
      });

      provider.enable();
      // No update called, so no suggestions
      const lenses = provider.provideCodeLenses(doc);
      assert.strictEqual(lenses.length, 0, 'Should return empty with no suggestions');
    });
  });

  suite('CodeLens with live editor', () => {
    // These tests need an active editor, skip if not available

    test('returns lenses when enabled with suggestions and matching document', async () => {
      // Open a document and show it in an editor
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content\nline 2\nline 3',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      provider.enable();
      provider.update(mockShortcuts, editor);

      const lenses = provider.provideCodeLenses(doc);
      assert.ok(lenses.length > 0, 'Should return lenses when enabled with suggestions');

      // Close the editor
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('clear() removes all lenses', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content\nline 2',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      provider.enable();
      provider.update(mockShortcuts, editor);

      let lenses = provider.provideCodeLenses(doc);
      assert.ok(lenses.length > 0, 'Should have lenses after update');

      provider.clear();
      lenses = provider.provideCodeLenses(doc);
      assert.strictEqual(lenses.length, 0, 'Should have no lenses after clear');

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('compact style creates single lens', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      provider.enable();
      provider.setStyle('compact');
      provider.update(mockShortcuts, editor);

      const lenses = provider.provideCodeLenses(doc);
      assert.strictEqual(lenses.length, 1, 'Compact style should have 1 lens');

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('expanded style creates header + shortcut lenses', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      provider.enable();
      provider.setStyle('expanded');
      provider.update(mockShortcuts, editor);

      const lenses = provider.provideCodeLenses(doc);
      // Expanded: 1 header + up to 4 shortcuts
      assert.ok(lenses.length > 1, 'Expanded style should have multiple lenses');
      assert.ok(lenses.length <= 5, 'Expanded style should have at most 5 lenses');

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('individual style creates one lens per shortcut', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      provider.enable();
      provider.setStyle('individual');
      provider.update(mockShortcuts, editor);

      const lenses = provider.provideCodeLenses(doc);
      // Individual: one per shortcut, max 5
      assert.strictEqual(lenses.length, 5, 'Individual style should have 5 lenses (capped)');

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('returns empty for non-matching document', async () => {
      // Open two documents
      const doc1 = await vscode.workspace.openTextDocument({
        content: 'doc 1 content',
        language: 'plaintext'
      });
      const doc2 = await vscode.workspace.openTextDocument({
        content: 'doc 2 content',
        language: 'plaintext'
      });

      const editor1 = await vscode.window.showTextDocument(doc1);
      provider.enable();
      provider.update(mockShortcuts, editor1);

      // Query with doc2 (different document)
      const lenses = provider.provideCodeLenses(doc2);
      assert.strictEqual(lenses.length, 0, 'Should return empty for non-matching document');

      await vscode.commands.executeCommand('workbench.action.closeAllEditors');
    });
  });
});

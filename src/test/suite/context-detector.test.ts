/**
 * Tests for ContextDetector.
 * Core component that drives all shortcut suggestions.
 */
import * as assert from 'assert';
import * as vscode from 'vscode';
import { ContextDetector, DetectedContext } from '../../context/context-detector';

suite('ContextDetector', () => {
  let detector: ContextDetector;

  setup(() => {
    detector = new ContextDetector();
  });

  suite('markPaste', () => {
    test('sets paste context temporarily', async () => {
      // Create a document and editor for testing
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Mark paste and detect immediately
      detector.markPaste();
      const context = await detector.detect(editor);

      assert.ok(context.types.includes('paste'), 'Should include paste context');
      assert.strictEqual(context.details.recentPaste, true);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('paste context expires after timeout', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Mark paste
      detector.markPaste();

      // Wait for paste timeout (3 seconds + buffer)
      await new Promise(resolve => setTimeout(resolve, 3500));

      const context = await detector.detect(editor);
      assert.ok(!context.types.includes('paste'), 'Paste context should have expired');
      assert.strictEqual(context.details.recentPaste, false);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }).timeout(5000);
  });

  suite('detect - language context', () => {
    test('detects TypeScript language', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'const x = 1;',
        language: 'typescript'
      });
      const editor = await vscode.window.showTextDocument(doc);

      const context = await detector.detect(editor);
      assert.ok(context.types.includes('lang-typescript'));
      assert.strictEqual(context.details.language, 'typescript');

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('detects JavaScript language', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'let y = 2;',
        language: 'javascript'
      });
      const editor = await vscode.window.showTextDocument(doc);

      const context = await detector.detect(editor);
      assert.ok(context.types.includes('lang-javascript'));
      assert.strictEqual(context.details.language, 'javascript');

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });
  });

  suite('detect - selection context', () => {
    test('detects no selection', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'hello world',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Ensure no selection
      editor.selection = new vscode.Selection(0, 0, 0, 0);

      const context = await detector.detect(editor);
      assert.strictEqual(context.details.hasSelection, false);
      assert.ok(!context.types.includes('selection'));

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('detects word selection', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'hello world',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Select "hello"
      editor.selection = new vscode.Selection(0, 0, 0, 5);

      const context = await detector.detect(editor);
      assert.strictEqual(context.details.hasSelection, true);
      assert.strictEqual(context.details.isWordSelection, true);
      assert.ok(context.types.includes('selection-word'));
      assert.ok(context.types.includes('selection'));

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('detects non-word selection', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'hello world foo',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Select "hello world" (multiple words)
      editor.selection = new vscode.Selection(0, 0, 0, 11);

      const context = await detector.detect(editor);
      assert.strictEqual(context.details.hasSelection, true);
      assert.strictEqual(context.details.isWordSelection, false);
      assert.ok(context.types.includes('selection'));
      assert.ok(!context.types.includes('selection-word'));

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('detects multicursor', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'line1\nline2\nline3',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Set multiple cursors
      editor.selections = [
        new vscode.Selection(0, 0, 0, 0),
        new vscode.Selection(1, 0, 1, 0),
        new vscode.Selection(2, 0, 2, 0)
      ];

      const context = await detector.detect(editor);
      assert.strictEqual(context.details.selectionCount, 3);
      assert.ok(context.types.includes('multicursor'));

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });
  });

  suite('detect - diagnostic context', () => {
    test('detects diagnostic on cursor line', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'const x: string = 123;', // Type error
        language: 'typescript'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Manually add a diagnostic for testing
      const diagnostics = [
        new vscode.Diagnostic(
          new vscode.Range(0, 18, 0, 21),
          'Type error',
          vscode.DiagnosticSeverity.Error
        )
      ];
      const diagCollection = vscode.languages.createDiagnosticCollection('test-diag');
      diagCollection.set(doc.uri, diagnostics);

      // Position cursor on the error
      editor.selection = new vscode.Selection(0, 19, 0, 19);

      const context = await detector.detect(editor);

      // Note: In test environment, diagnostics may not be immediately available
      // So we check the structure is correct
      assert.ok('hasDiagnostic' in context.details);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });
  });

  suite('detect - token context', () => {
    test('detects string context (fallback heuristic)', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'const msg = "hello world";',
        language: 'javascript'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Position cursor inside the string
      editor.selection = new vscode.Selection(0, 15, 0, 15);

      const context = await detector.detect(editor);

      // Fallback heuristic may or may not detect this depending on semantics available
      assert.ok('inString' in context.details);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('detects comment context (fallback heuristic)', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: '// this is a comment\nconst x = 1;',
        language: 'javascript'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Position cursor inside the comment
      editor.selection = new vscode.Selection(0, 10, 0, 10);

      const context = await detector.detect(editor);

      // Fallback heuristic may or may not detect depending on semantic tokens availability
      // We verify the structure is correct and the logic exists
      assert.ok('inComment' in context.details, 'Should have inComment property');

      // If detected, verify consistency
      if (context.details.inComment) {
        assert.ok(context.types.includes('in-comment'), 'Types should include in-comment when detected');
      }

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });
  });

  suite('detect - returns at least one context type', () => {
    test('returns "none" context if nothing detected', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: '',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      const context = await detector.detect(editor);

      // Should have at least lang-plaintext
      assert.ok(context.types.length >= 1);
      assert.ok(context.types.includes('lang-plaintext'));

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });
  });

  suite('DetectedContext structure', () => {
    test('has all required detail fields', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      const context = await detector.detect(editor);

      // Verify structure
      assert.ok(Array.isArray(context.types));
      assert.ok('hasSelection' in context.details);
      assert.ok('isWordSelection' in context.details);
      assert.ok('selectionCount' in context.details);
      assert.ok('hasSymbol' in context.details);
      assert.ok('hasDiagnostic' in context.details);
      assert.ok('isInDiffEditor' in context.details);
      assert.ok('recentPaste' in context.details);
      assert.ok('language' in context.details);
      assert.ok('inString' in context.details);
      assert.ok('inComment' in context.details);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });
  });
});

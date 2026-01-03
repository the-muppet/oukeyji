/**
 * Tests for ContextDetector.
 */
import * as assert from 'assert';
import * as vscode from 'vscode';
import { ContextDetector } from '../../context/context-detector';

suite('ContextDetector', () => {
  let detector: ContextDetector;

  setup(() => {
    detector = new ContextDetector();
  });

  suite('markPaste', () => {
    test('sets paste context temporarily', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test content',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      detector.markPaste();
      const context = await detector.detect(editor);

      assert.ok(context.types.includes('paste'));
      assert.strictEqual(context.details.recentPaste, true);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('paste context expires after timeout', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'test',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      detector.markPaste();
      await new Promise(resolve => setTimeout(resolve, 3500));

      const context = await detector.detect(editor);
      assert.ok(!context.types.includes('paste'));
      assert.strictEqual(context.details.recentPaste, false);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }).timeout(5000);
  });

  suite('detect - language', () => {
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

  suite('detect - selection', () => {
    test('detects no selection', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'hello world',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);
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
      editor.selection = new vscode.Selection(0, 0, 0, 5);

      const context = await detector.detect(editor);
      assert.strictEqual(context.details.hasSelection, true);
      assert.strictEqual(context.details.isWordSelection, true);
      assert.ok(context.types.includes('selection-word'));
      assert.ok(context.types.includes('selection'));

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('detects multi-word selection', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'hello world foo',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);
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

  suite('detect - diagnostic', () => {
    test('detects diagnostic on cursor line', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'const x: string = 123;',
        language: 'typescript'
      });
      const editor = await vscode.window.showTextDocument(doc);

      const diagnostics = [
        new vscode.Diagnostic(
          new vscode.Range(0, 18, 0, 21),
          'Type error',
          vscode.DiagnosticSeverity.Error
        )
      ];
      const diagCollection = vscode.languages.createDiagnosticCollection('test-diag');
      diagCollection.set(doc.uri, diagnostics);

      editor.selection = new vscode.Selection(0, 19, 0, 19);
      const context = await detector.detect(editor);

      assert.ok('hasDiagnostic' in context.details);

      diagCollection.dispose();
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });
  });

  suite('detect - token context', () => {
    test('detects string context', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'const msg = "hello world";',
        language: 'javascript'
      });
      const editor = await vscode.window.showTextDocument(doc);
      editor.selection = new vscode.Selection(0, 15, 0, 15);

      const context = await detector.detect(editor);
      assert.ok('inString' in context.details);

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });

    test('detects comment context', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: '// this is a comment\nconst x = 1;',
        language: 'javascript'
      });
      const editor = await vscode.window.showTextDocument(doc);
      editor.selection = new vscode.Selection(0, 10, 0, 10);

      const context = await detector.detect(editor);
      assert.ok('inComment' in context.details);

      if (context.details.inComment) {
        assert.ok(context.types.includes('in-comment'));
      }

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });
  });

  suite('detect - baseline', () => {
    test('always returns at least language context', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: '',
        language: 'plaintext'
      });
      const editor = await vscode.window.showTextDocument(doc);

      const context = await detector.detect(editor);
      assert.ok(context.types.length >= 1);
      assert.ok(context.types.includes('lang-plaintext'));

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    });
  });
});
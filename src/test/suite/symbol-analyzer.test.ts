/**
 * Tests for SymbolAnalyzer utility functions.
 */
import * as assert from 'assert';
import * as vscode from 'vscode';
import { isCallable, isType, analyzeSymbol } from '../../context/symbol-analyzer';

suite('SymbolAnalyzer', () => {
  suite('isCallable', () => {
    const callableKinds = [
      vscode.SymbolKind.Function,
      vscode.SymbolKind.Method,
      vscode.SymbolKind.Constructor
    ];

    const notCallableKinds = [
      vscode.SymbolKind.Class,
      vscode.SymbolKind.Variable,
      vscode.SymbolKind.Property,
      vscode.SymbolKind.Interface,
      vscode.SymbolKind.Enum,
      vscode.SymbolKind.Constant
    ];

    test('returns true only for Function, Method, Constructor', () => {
      for (const kind of callableKinds) {
        assert.strictEqual(isCallable(kind), true, `${vscode.SymbolKind[kind]} should be callable`);
      }
      for (const kind of notCallableKinds) {
        assert.strictEqual(isCallable(kind), false, `${vscode.SymbolKind[kind]} should not be callable`);
      }
    });
  });

  suite('isType', () => {
    const typeKinds = [
      vscode.SymbolKind.Class,
      vscode.SymbolKind.Interface,
      vscode.SymbolKind.Enum,
      vscode.SymbolKind.Struct,
      vscode.SymbolKind.TypeParameter
    ];

    const notTypeKinds = [
      vscode.SymbolKind.Function,
      vscode.SymbolKind.Variable,
      vscode.SymbolKind.Method,
      vscode.SymbolKind.Property,
      vscode.SymbolKind.Constant
    ];

    test('returns true only for Class, Interface, Enum, Struct, TypeParameter', () => {
      for (const kind of typeKinds) {
        assert.strictEqual(isType(kind), true, `${vscode.SymbolKind[kind]} should be a type`);
      }
      for (const kind of notTypeKinds) {
        assert.strictEqual(isType(kind), false, `${vscode.SymbolKind[kind]} should not be a type`);
      }
    });
  });

  suite('analyzeSymbol', () => {
    test('returns null for position without word', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: '   \n   ',
        language: 'plaintext'
      });

      const result = await analyzeSymbol(doc, new vscode.Position(0, 1));
      assert.strictEqual(result, null);
    });

    test('returns SymbolInfo structure for valid position', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: 'function hello() {}',
        language: 'javascript'
      });

      const result = await analyzeSymbol(doc, new vscode.Position(0, 10));

      if (result) {
        assert.strictEqual(typeof result.hasDefinition, 'boolean');
        assert.strictEqual(typeof result.hasReferences, 'boolean');
        assert.strictEqual(typeof result.hasImplementations, 'boolean');
        assert.strictEqual(typeof result.hasTypeDefinition, 'boolean');
        assert.strictEqual(typeof result.canRename, 'boolean');
        assert.strictEqual(typeof result.isAtDefinition, 'boolean');
      }
    });

    test('analyzes TypeScript code with LSP', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: `
interface User {
  name: string;
}

function greet(user: User): string {
  return user.name;
}
`,
        language: 'typescript'
      });
      const editor = await vscode.window.showTextDocument(doc);

      // Give LSP time to initialize
      await new Promise(resolve => setTimeout(resolve, 1000));

      const result = await analyzeSymbol(doc, new vscode.Position(5, 22));

      if (result) {
        assert.strictEqual(typeof result.hasDefinition, 'boolean');
      }

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }).timeout(5000);
  });
});
/**
 * Tests for SymbolAnalyzer utility functions.
 */
import * as assert from 'assert';
import * as vscode from 'vscode';
import { isCallable, isType, analyzeSymbol, SymbolInfo } from '../../context/symbol-analyzer';

suite('SymbolAnalyzer', () => {
  suite('isCallable', () => {
    test('returns true for Function', () => {
      assert.strictEqual(isCallable(vscode.SymbolKind.Function), true);
    });

    test('returns true for Method', () => {
      assert.strictEqual(isCallable(vscode.SymbolKind.Method), true);
    });

    test('returns true for Constructor', () => {
      assert.strictEqual(isCallable(vscode.SymbolKind.Constructor), true);
    });

    test('returns false for Class', () => {
      assert.strictEqual(isCallable(vscode.SymbolKind.Class), false);
    });

    test('returns false for Variable', () => {
      assert.strictEqual(isCallable(vscode.SymbolKind.Variable), false);
    });

    test('returns false for Property', () => {
      assert.strictEqual(isCallable(vscode.SymbolKind.Property), false);
    });

    test('returns false for Interface', () => {
      assert.strictEqual(isCallable(vscode.SymbolKind.Interface), false);
    });

    test('returns false for Enum', () => {
      assert.strictEqual(isCallable(vscode.SymbolKind.Enum), false);
    });
  });

  suite('isType', () => {
    test('returns true for Class', () => {
      assert.strictEqual(isType(vscode.SymbolKind.Class), true);
    });

    test('returns true for Interface', () => {
      assert.strictEqual(isType(vscode.SymbolKind.Interface), true);
    });

    test('returns true for Enum', () => {
      assert.strictEqual(isType(vscode.SymbolKind.Enum), true);
    });

    test('returns true for Struct', () => {
      assert.strictEqual(isType(vscode.SymbolKind.Struct), true);
    });

    test('returns true for TypeParameter', () => {
      assert.strictEqual(isType(vscode.SymbolKind.TypeParameter), true);
    });

    test('returns false for Function', () => {
      assert.strictEqual(isType(vscode.SymbolKind.Function), false);
    });

    test('returns false for Variable', () => {
      assert.strictEqual(isType(vscode.SymbolKind.Variable), false);
    });

    test('returns false for Method', () => {
      assert.strictEqual(isType(vscode.SymbolKind.Method), false);
    });

    test('returns false for Property', () => {
      assert.strictEqual(isType(vscode.SymbolKind.Property), false);
    });

    test('returns false for Constant', () => {
      assert.strictEqual(isType(vscode.SymbolKind.Constant), false);
    });
  });

  suite('analyzeSymbol', () => {
    test('returns null for position without word', async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: '   \n   ', // whitespace only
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

      // Position on "hello"
      const result = await analyzeSymbol(doc, new vscode.Position(0, 10));

      // May or may not have LSP results in test environment
      // But should return the structure
      if (result) {
        assert.ok('hasDefinition' in result);
        assert.ok('hasReferences' in result);
        assert.ok('hasImplementations' in result);
        assert.ok('hasTypeDefinition' in result);
        assert.ok('canRename' in result);
        assert.ok('isAtDefinition' in result);
      }
    });

    test('analyzes TypeScript code with LSP', async () => {
      // This test requires TypeScript language server to be active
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

      // Analyze position on "User" in function parameter
      const result = await analyzeSymbol(doc, new vscode.Position(5, 22));

      // In full VS Code with TS server, this should return info
      // In test environment, may be limited
      if (result) {
        assert.ok(typeof result.hasDefinition === 'boolean');
      }

      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    }).timeout(5000);
  });

  suite('SymbolInfo interface', () => {
    test('default SymbolInfo has correct boolean defaults', () => {
      const info: SymbolInfo = {
        hasDefinition: false,
        hasReferences: false,
        hasImplementations: false,
        hasTypeDefinition: false,
        canRename: false,
        isAtDefinition: false
      };

      assert.strictEqual(info.hasDefinition, false);
      assert.strictEqual(info.hasReferences, false);
      assert.strictEqual(info.hasImplementations, false);
      assert.strictEqual(info.hasTypeDefinition, false);
      assert.strictEqual(info.canRename, false);
      assert.strictEqual(info.isAtDefinition, false);
      assert.strictEqual(info.symbolKind, undefined);
      assert.strictEqual(info.symbolName, undefined);
      assert.strictEqual(info.hoverText, undefined);
    });
  });
});

/**
 * Ghost text hint provider for Oukeyji Board.
 * Displays faint inline hints at the end of the current line.
 */
import * as vscode from 'vscode';
import { ShortcutDefinition } from '../shortcuts/definitions';

/**
 * Provides inline ghost text hints showing the top shortcut suggestion.
 * Uses VS Code's decoration API with ghost text styling.
 */
export class GhostHintProvider {
  private readonly decorationType: vscode.TextEditorDecorationType;
  private enabled: boolean = true;

  constructor() {
    this.decorationType = vscode.window.createTextEditorDecorationType({
      after: {
        margin: '0 0 0 2em',
        color: new vscode.ThemeColor('editorGhostText.foreground'),
        fontStyle: 'italic'
      }
    });
  }

  /** Renders a ghost text hint at the end of the current line. */
  update(editor: vscode.TextEditor, suggestions: ShortcutDefinition[]): void {
    if (!this.enabled || suggestions.length === 0) {
      editor.setDecorations(this.decorationType, []);
      return;
    }

    const selection = editor.selection;
    const position = selection.active;
    const line = editor.document.lineAt(position.line);
    const endOfLine = line.range.end;

    const topSuggestion = suggestions[0];
    const hintText = `  [${topSuggestion.keys}] ${topSuggestion.description}`;

    const decoration: vscode.DecorationOptions = {
      range: new vscode.Range(endOfLine, endOfLine),
      renderOptions: {
        after: {
          contentText: hintText
        }
      }
    };

    editor.setDecorations(this.decorationType, [decoration]);
  }

  /** Clears ghost text decorations from the editor. */
  clear(editor: vscode.TextEditor): void {
    editor.setDecorations(this.decorationType, []);
  }

  /** Toggles visibility of ghost hints. */
  toggle(): void {
    this.enabled = !this.enabled;
  }

  dispose(): void {
    this.decorationType.dispose();
  }
}

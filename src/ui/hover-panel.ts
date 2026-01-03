import * as vscode from 'vscode';
import { ShortcutDefinition } from '../shortcuts/definitions';

/**
 * Provides a QuickPick panel for viewing and executing shortcut suggestions.
 * Triggered via the oukeyji.expandSuggestions command (Ctrl+Shift+K).
 */
export class HoverPanelProvider {
  private currentSuggestions: ShortcutDefinition[] = [];

  /** Updates the cached suggestions to display when panel is opened. */
  update(suggestions: ShortcutDefinition[]): void {
    this.currentSuggestions = suggestions;
  }

  /**
   * Opens a QuickPick panel showing all current suggestions.
   * Selecting an item executes the associated command.
   */
  async showPanel(): Promise<void> {
    if (this.currentSuggestions.length === 0) {
      vscode.window.showInformationMessage('No shortcuts available for current context');
      return;
    }

    const items = this.currentSuggestions.map(s => ({
      label: `$(keyboard) ${s.keys}`,
      description: s.description,
      detail: `Command: ${s.command}`,
      shortcut: s
    }));

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'Oukeyji Shortcuts - Select to execute',
      matchOnDescription: true
    });

    if (selected) {
      vscode.commands.executeCommand(selected.shortcut.command);
    }
  }

  dispose(): void {
    // No resources to dispose
    // but method provided for interface consistency
    // Elmo 1/3/2026
  }
}

/**
 * Displays shortcut suggestions as a faded overlay decoration at the end of the current line.
 * Auto-fades after a configurable delay (default 3 seconds).
 */
export class TooltipOverlayProvider {
  private decorationType: vscode.TextEditorDecorationType;
  private enabled: boolean = true;
  private fadeTimeout: NodeJS.Timeout | undefined;
  private readonly fadeDelay: number = 3000;

  constructor() {
    this.decorationType = vscode.window.createTextEditorDecorationType({
      after: {
        margin: '0 0 0 3em',
        backgroundColor: 'rgba(60, 60, 60, 0.8)',
        color: 'rgba(200, 200, 200, 0.9)',
        border: '1px solid rgba(100, 100, 100, 0.5)',
        fontStyle: 'normal',
        fontWeight: 'normal',
        textDecoration: 'none'
      }
    });
  }

  /**
   * Renders shortcut hints as a decoration at the end of the current line.
   * Shows up to 2 suggestions in format: "Ctrl+D Add Next | Shift+F12 Refs"
   */
  update(editor: vscode.TextEditor, suggestions: ShortcutDefinition[]): void {
    if (!this.enabled || suggestions.length === 0) {
      this.clear(editor);
      return;
    }

    if (this.fadeTimeout) {
      clearTimeout(this.fadeTimeout);
    }

    const position = editor.selection.active;
    const line = editor.document.lineAt(position.line);
    const endOfLine = line.range.end;

    const text = suggestions
      .slice(0, 2)
      .map(s => `${s.keys} ${this.truncate(s.description, 10)}`)
      .join('  |  ');

    const decoration: vscode.DecorationOptions = {
      range: new vscode.Range(endOfLine, endOfLine),
      renderOptions: {
        after: {
          contentText: text
        }
      }
    };

    editor.setDecorations(this.decorationType, [decoration]);

    this.fadeTimeout = setTimeout(() => {
      this.clear(editor);
    }, this.fadeDelay);
  }

  private truncate(text: string, maxLen: number): string {
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen) + '..';
  }

  /** Clears all tooltip decorations from the editor. */
  clear(editor: vscode.TextEditor): void {
    editor.setDecorations(this.decorationType, []);
  }

  /** Toggles visibility of tooltip overlays. */
  toggle(): void {
    this.enabled = !this.enabled;
  }

  dispose(): void {
    if (this.fadeTimeout) {
      clearTimeout(this.fadeTimeout);
    }
    this.decorationType.dispose();
  }
}

/**
 * CodeLens-based shortcut hints for Oukeyji Board.
 * Shows contextual shortcuts above the current line.
 */
import * as vscode from 'vscode';
import { ShortcutDefinition } from '../shortcuts/definitions';

/**
 * Provides CodeLens hints above the cursor line.
 * Less ephemeral than decorations - good for "practice mode".
 */
export class HintCodeLensProvider implements vscode.CodeLensProvider {
  private suggestions: ShortcutDefinition[] = [];
  private targetLine: number = -1;
  private targetUri: string = '';
  private enabled: boolean = false;
  private displayStyle: 'compact' | 'expanded' | 'individual' = 'compact';

  private _onDidChangeCodeLenses = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this._onDidChangeCodeLenses.event;

  /** Updates the suggestions to display above the given line. */
  update(suggestions: ShortcutDefinition[], editor: vscode.TextEditor): void {
    this.suggestions = suggestions;
    this.targetLine = editor.selection.active.line;
    this.targetUri = editor.document.uri.toString();
    this._onDidChangeCodeLenses.fire();
  }

  /** Clears all CodeLens hints. */
  clear(): void {
    this.suggestions = [];
    this.targetLine = -1;
    this.targetUri = '';
    this._onDidChangeCodeLenses.fire();
  }

  /** Enables CodeLens hints. */
  enable(): void {
    this.enabled = true;
    this._onDidChangeCodeLenses.fire();
  }

  /** Disables CodeLens hints. */
  disable(): void {
    this.enabled = false;
    this._onDidChangeCodeLenses.fire();
  }

  /** Toggles CodeLens hints on/off. */
  toggle(): void {
    this.enabled = !this.enabled;
    this._onDidChangeCodeLenses.fire();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** Sets the display style for CodeLens. */
  setStyle(style: 'compact' | 'expanded' | 'individual'): void {
    this.displayStyle = style;
    this._onDidChangeCodeLenses.fire();
  }

  getStyle(): 'compact' | 'expanded' | 'individual' {
    return this.displayStyle;
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    if (!this.enabled || this.suggestions.length === 0 || this.targetLine < 0) {
      return [];
    }

    // Only show for the document we're tracking
    if (document.uri.toString() !== this.targetUri) {
      return [];
    }

    const range = new vscode.Range(this.targetLine, 0, this.targetLine, 0);

    switch (this.displayStyle) {
      case 'individual':
        return this.buildIndividualLenses(range);
      case 'expanded':
        return this.buildExpandedLenses(range);
      case 'compact':
      default:
        return this.buildCompactLenses(range);
    }
  }

  /** Single CodeLens with all shortcuts inline. */
  private buildCompactLenses(range: vscode.Range): vscode.CodeLens[] {
    const combined = this.suggestions
      .slice(0, 3)
      .map(s => `${s.keys}: ${s.description}`)
      .join('  |  ');

    return [
      new vscode.CodeLens(range, {
        title: `$(lightbulb) ${combined}`,
        command: 'oukeyji.expandSuggestions',
        tooltip: 'Click to see all shortcuts (Ctrl+Shift+K)'
      })
    ];
  }

  /** Multiple CodeLens, one per shortcut with better formatting. */
  private buildExpandedLenses(range: vscode.Range): vscode.CodeLens[] {
    const lenses: vscode.CodeLens[] = [];

    // Header lens
    lenses.push(new vscode.CodeLens(range, {
      title: '$(keyboard) Shortcuts',
      command: 'oukeyji.expandSuggestions',
      tooltip: 'Click for full list'
    }));

    // One lens per shortcut (up to 4)
    for (const s of this.suggestions.slice(0, 4)) {
      lenses.push(new vscode.CodeLens(range, {
        title: `  ${s.keys} - ${s.description}`,
        command: 'oukeyji.trackCommand',
        arguments: [s.command, s.id],
        tooltip: `Execute: ${s.command}`
      }));
    }

    return lenses;
  }

  /** Each shortcut as a separate clickable CodeLens. */
  private buildIndividualLenses(range: vscode.Range): vscode.CodeLens[] {
    return this.suggestions.slice(0, 5).map(s =>
      new vscode.CodeLens(range, {
        title: `$(keyboard) ${s.keys}`,
        command: 'oukeyji.trackCommand',
        arguments: [s.command, s.id],
        tooltip: s.description
      })
    );
  }

  dispose(): void {
    this._onDidChangeCodeLenses.dispose();
  }
}

/**
 * Registers the CodeLens provider.
 * Call this in activate().
 */
export function registerHintCodeLens(
  context: vscode.ExtensionContext
): HintCodeLensProvider {
  const provider = new HintCodeLensProvider();

  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider({ scheme: 'file' }, provider),
    vscode.languages.registerCodeLensProvider({ scheme: 'untitled' }, provider),
    provider
  );

  return provider;
}

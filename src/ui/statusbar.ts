/**
 * Status bar UI for Oukeyji Board.
 * Displays shortcut suggestions in VS Code's status bar.
 */
import * as vscode from 'vscode';
import { ShortcutDefinition } from '../shortcuts/definitions';

export type StatusBarMode = 'compact' | 'expanded';

/**
 * Provides status bar display of shortcut suggestions.
 * Supports compact mode (top shortcut only) and expanded mode (multiple shortcuts).
 */
export class StatusBarProvider {
  private readonly statusBarItem: vscode.StatusBarItem;
  private enabled: boolean = true;
  private mode: StatusBarMode = 'compact';
  private currentSuggestions: ShortcutDefinition[] = [];

  constructor() {
    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100
    );
    this.statusBarItem.name = 'Oukeyji Board';
    this.statusBarItem.command = 'oukeyji.expandSuggestions';
  }

  /** Updates the status bar with new suggestions. */
  update(suggestions: ShortcutDefinition[]): void {
    this.currentSuggestions = suggestions;

    if (!this.enabled || suggestions.length === 0) {
      this.statusBarItem.hide();
      return;
    }

    if (this.mode === 'compact') {
      this.renderCompact(suggestions);
    } else {
      this.renderExpanded(suggestions);
    }

    this.statusBarItem.show();
  }

  private renderCompact(suggestions: ShortcutDefinition[]): void {
    const top = suggestions[0];
    this.statusBarItem.text = `$(keyboard) ${top.keys}`;
    this.statusBarItem.tooltip = this.buildTooltip(suggestions);
  }

  private renderExpanded(suggestions: ShortcutDefinition[]): void {
    const text = suggestions
      .slice(0, 3)
      .map(s => `[${s.keys}] ${this.truncate(s.description, 12)}`)
      .join(' | ');

    this.statusBarItem.text = `$(keyboard) ${text}`;
    this.statusBarItem.tooltip = this.buildTooltip(suggestions);
  }

  private truncate(text: string, maxLen: number): string {
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen - 1) + '...';
  }

  private buildTooltip(suggestions: ShortcutDefinition[]): vscode.MarkdownString {
    const md = new vscode.MarkdownString();
    md.isTrusted = true;
    md.supportHtml = true;

    md.appendMarkdown('### Oukeyji Suggestions\n\n');
    md.appendMarkdown('| Key | Action |\n|---|---|\n');

    for (const s of suggestions) {
      md.appendMarkdown(`| \`${s.keys}\` | ${s.description} |\n`);
    }

    md.appendMarkdown('\n---\n');
    md.appendMarkdown('*Press `Ctrl+Shift+K` to expand*');
    return md;
  }

  /** Returns current display mode. */
  getMode(): StatusBarMode {
    return this.mode;
  }

  /** Cycles between compact and expanded mode. */
  cycleMode(): void {
    this.mode = this.mode === 'compact' ? 'expanded' : 'compact';
    this.update(this.currentSuggestions);
  }

  /** Toggles visibility of the status bar. */
  toggle(): void {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this.statusBarItem.hide();
    }
  }

  /** Enables the status bar. */
  enable(): void {
    this.enabled = true;
  }

  /** Disables and hides the status bar. */
  disable(): void {
    this.enabled = false;
    this.statusBarItem.hide();
  }

  /** Sets the display mode. */
  setMode(mode: StatusBarMode): void {
    this.mode = mode;
    this.update(this.currentSuggestions);
  }

  /** Returns true if status bar is enabled. */
  isEnabled(): boolean {
    return this.enabled;
  }

  dispose(): void {
    this.statusBarItem.dispose();
  }
}

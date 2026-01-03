/**
 * Unified hint panel manager for Oukeyji Board.
 * Intelligently switches between display modes based on editor context.
 */
import * as vscode from 'vscode';
import { ShortcutDefinition } from '../shortcuts/definitions';

// =============================================================================
// Types & Configuration
// =============================================================================

export type DisplayMode = 'vertical' | 'compact' | 'ghost' | 'none';

export interface HintManagerConfig {
  preferredMode: DisplayMode;
  fallbackMode: DisplayMode;
  showStatusBar: boolean;
  statusBarMode: 'compact' | 'expanded';
  fadeDelayMs: number;
  maxHints: number;
  verticalMinLines: number;  // Min lines below cursor for vertical mode
  theme: HintTheme;
}

export interface HintTheme {
  textOpacity: number;
  borderOpacity: number;
  backgroundColor: string;
  borderColor: string;
  borderRadius: string;
  fontSize: number;
  padding: string;
}

const DEFAULT_THEME: HintTheme = {
  textOpacity: 0.75,
  borderOpacity: 0.35,
  backgroundColor: 'rgba(30, 30, 30, 0.92)',
  borderColor: 'rgba(110, 110, 110, VAR_OPACITY)',  // VAR_OPACITY replaced at runtime
  borderRadius: '5px',
  fontSize: 12,
  padding: '3px 12px'
};

const DEFAULT_CONFIG: HintManagerConfig = {
  preferredMode: 'vertical',
  fallbackMode: 'compact',
  showStatusBar: true,
  statusBarMode: 'compact',
  fadeDelayMs: 4500,
  maxHints: 4,
  verticalMinLines: 2,
  theme: DEFAULT_THEME
};

/**
 * Manages all hint display modes and switches between them intelligently.
 * Provides methods to update, clear, and configure hint displays.
 * Itegrates with status bar for shortcut overview.
 */
export class HintManager {
  private config: HintManagerConfig;
  private enabled: boolean = true;
  private currentMode: DisplayMode = 'none';
  
  // Display components
  private verticalDecorations: Map<number, vscode.TextEditorDecorationType> = new Map();
  private compactDecoration: vscode.TextEditorDecorationType | undefined;
  private ghostDecoration: vscode.TextEditorDecorationType | undefined;
  private statusBarItem: vscode.StatusBarItem;
  
  // State
  private fadeTimeout: NodeJS.Timeout | undefined;
  private currentEditor: vscode.TextEditor | undefined;
  private currentSuggestions: ShortcutDefinition[] = [];

  /** Initializes the hint manager with optional configuration overrides. */
  constructor(config?: Partial<HintManagerConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    
    // Initialize status bar
    this.statusBarItem = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100
    );
    this.statusBarItem.name = 'Oukeyji Shortcuts';
    this.statusBarItem.command = 'oukeyji.expandSuggestions';
  }

  /**
   * Main update method. Analyzes context and chooses best display mode.
   */
  update(editor: vscode.TextEditor, suggestions: ShortcutDefinition[]): void {
    // Clear previous state
    this.clearAll(editor);
    this.currentEditor = editor;
    this.currentSuggestions = suggestions;

    if (!this.enabled || suggestions.length === 0) {
      this.statusBarItem.hide();
      return;
    }

    // Reset fade timer
    if (this.fadeTimeout) {
      clearTimeout(this.fadeTimeout);
    }

    // Determine best display mode
    const mode = this.selectDisplayMode(editor, suggestions);
    this.currentMode = mode;

    // Render based on selected mode
    switch (mode) {
      case 'vertical':
        this.renderVertical(editor, suggestions);
        break;
      case 'compact':
        this.renderCompact(editor, suggestions);
        break;
      case 'ghost':
        this.renderGhost(editor, suggestions);
        break;
      case 'none':
        break;
    }

    // Always update status bar if enabled
    if (this.config.showStatusBar) {
      this.updateStatusBar(suggestions);
    }

    // Set fade timer
    this.fadeTimeout = setTimeout(() => {
      this.clearDecorations(editor);
    }, this.config.fadeDelayMs);
  }

  /**
   * Selects the best display mode based on editor context.
   */
  private selectDisplayMode(
    editor: vscode.TextEditor,
    suggestions: ShortcutDefinition[]
  ): DisplayMode {
    if (this.config.preferredMode === 'none') {
      return 'none';
    }

    const position = editor.selection.active;
    const lineCount = editor.document.lineCount;
    const linesBelow = lineCount - position.line - 1;
    const hintsToShow = Math.min(suggestions.length, this.config.maxHints);

    // Check if vertical mode is viable
    if (this.config.preferredMode === 'vertical') {
      // Need enough lines below, and they should be "usable"
      // (not in the middle of a dense code block ideally, but we can't easily detect that)
      if (linesBelow >= Math.max(hintsToShow, this.config.verticalMinLines)) {
        return 'vertical';
      }
      // Fall back
      return this.config.fallbackMode;
    }

    return this.config.preferredMode;
  }

  /** Renders vertical hint decorations below the cursor line.
  *private renderVertical(editor: vscode.TextEditor, suggestions: ShortcutDefinition[]): void {
  *  const position = editor.selection.active;
  *  const document = editor.document;
  *  const hintsToShow = Math.min(suggestions.length, this.config.maxHints);
  *  
  *  // Format lines with aligned keys
  *  const formatted = this.formatAligned(suggestions.slice(0, hintsToShow));
  *  const maxWidth = Math.max(...formatted.map(f => f.length));
*
  *  for (let i = 0; i < formatted.length; i++) {
  *    const targetLineNum = position.line + i;
  *    if (targetLineNum >= document.lineCount) break;
*
  *    const targetLine = document.lineAt(targetLineNum);
  *    const text = formatted[i].padEnd(maxWidth);
  *    
  *    // Determine border style based on position in the block
  *    const borderStyle = this.getVerticalBorderStyle(i, formatted.length);
  *    
  *    const decorationType = vscode.window.createTextEditorDecorationType({
  *      after: {
  *        contentText: text,
  *        margin: i === 0 ? '0 0 0 2.5em' : '0 0 0 2.5em',
  *        color: `rgba(180, 180, 180, ${this.config.theme.textOpacity})`,
  *        fontStyle: 'normal',
  *        fontWeight: 'normal',
  *        textDecoration: `none;
  *          font-size: ${this.config.theme.fontSize}px;
  *          font-family: var(--vscode-editor-font-family);
  *          background: ${this.config.theme.backgroundColor};
  *          padding: ${this.getVerticalPadding(i, formatted.length)};
  *          ${borderStyle}
  *          white-space: pre;
  *        `
  *      }
  *    });
*
  *    this.verticalDecorations.set(i, decorationType);
*
  *    editor.setDecorations(decorationType, [{
  *      range: new vscode.Range(targetLine.range.end, targetLine.range.end)
  *    }]);
  *  }
  *}
  */
 
  /** Renders vertical hint decorations as a single combined block. */
  private renderVertical(editor: vscode.TextEditor, suggestions: ShortcutDefinition[]): void {
    const position = editor.selection.active;
    const line = editor.document.lineAt(position.line);
    const hintsToShow = Math.min(suggestions.length, this.config.maxHints);

    const formatted = this.formatAligned(suggestions.slice(0, hintsToShow));
    const text = formatted.join('  │  ');  // Single line with separator

    const { borderOpacity, borderColor, borderRadius, backgroundColor, fontSize, padding, textOpacity } = this.config.theme;
    const color = borderColor.replace('VAR_OPACITY', borderOpacity.toString());

    const decorationType = vscode.window.createTextEditorDecorationType({
      after: {
        contentText: text,
        margin: '0 0 0 2.5em',
        color: `rgba(180, 180, 180, ${textOpacity})`,
        fontStyle: 'normal',
        fontWeight: 'normal',
        textDecoration: `none;
          font-size: ${fontSize}px;
          font-family: var(--vscode-editor-font-family);
          background: ${backgroundColor};
          padding: ${padding};
          border: 1px solid ${color};
          border-radius: ${borderRadius};
          white-space: pre;
        `
      }
    });

    this.verticalDecorations.set(0, decorationType);
    editor.setDecorations(decorationType, [{
      range: new vscode.Range(line.range.end, line.range.end)
    }]);
  }

  /** Calculates border style for vertical hint decorations. */
  private getVerticalBorderStyle(index: number, total: number): string {
    const { borderRadius, borderOpacity, borderColor } = this.config.theme;
    const color = borderColor.replace('VAR_OPACITY', borderOpacity.toString());
    
    if (total === 1) {
      return `
        border: 1px solid ${color};
        border-radius: ${borderRadius};
      `;
    }
    
    if (index === 0) {
      return `
        border: 1px solid ${color};
        border-bottom: none;
        border-radius: ${borderRadius} ${borderRadius} 0 0;
      `;
    }
    
    if (index === total - 1) {
      return `
        border: 1px solid ${color};
        border-top: none;
        border-radius: 0 0 ${borderRadius} ${borderRadius};
      `;
    }
    
    return `
      border-left: 1px solid ${color};
      border-right: 1px solid ${color};
    `;
  }

  /** Calculates padding for vertical hint decorations. */
  private getVerticalPadding(index: number, total: number): string {
    const base = this.config.theme.padding;
    // Parse base padding (e.g., "3px 12px")
    const [vertical, horizontal] = base.split(' ').map(s => parseInt(s));
    
    if (total === 1) {
      return base;
    }
    
    if (index === 0) {
      return `${vertical}px ${horizontal}px ${vertical - 1}px ${horizontal}px`;
    }
    
    if (index === total - 1) {
      return `${vertical - 1}px ${horizontal}px ${vertical}px ${horizontal}px`;
    }
    
    return `${vertical - 1}px ${horizontal}px`;
  }

  /** Renders compact hint showing multiple shortcuts inline. */
  private renderCompact(editor: vscode.TextEditor, suggestions: ShortcutDefinition[]): void {
    const position = editor.selection.active;
    const line = editor.document.lineAt(position.line);
    const hintsToShow = Math.min(suggestions.length, this.config.maxHints);

    const formatted = suggestions
      .slice(0, hintsToShow)
      .map(s => `${s.keys}: ${s.description}`)
      .join('  │  ');

    const { borderOpacity, borderColor, borderRadius, backgroundColor, fontSize, padding, textOpacity } = this.config.theme;
    const color = borderColor.replace('VAR_OPACITY', borderOpacity.toString());

    this.compactDecoration = vscode.window.createTextEditorDecorationType({
      after: {
        contentText: formatted,
        margin: '0 0 0 2.5em',
        color: `rgba(180, 180, 180, ${textOpacity})`,
        fontStyle: 'normal',
        textDecoration: `none;
          font-size: ${fontSize}px;
          font-family: var(--vscode-editor-font-family);
          background: ${backgroundColor};
          padding: ${padding};
          border: 1px solid ${color};
          border-radius: ${borderRadius};
          white-space: pre;
        `
      }
    });

    editor.setDecorations(this.compactDecoration, [{
      range: new vscode.Range(line.range.end, line.range.end)
    }]);
  }

  /** Renders ghost hint showing only the top shortcut inline. */
  private renderGhost(editor: vscode.TextEditor, suggestions: ShortcutDefinition[]): void {
    const position = editor.selection.active;
    const line = editor.document.lineAt(position.line);
    const top = suggestions[0];

    const text = `  [${top.keys}] ${top.description}`;

    this.ghostDecoration = vscode.window.createTextEditorDecorationType({
      after: {
        contentText: text,
        margin: '0 0 0 2em',
        color: new vscode.ThemeColor('editorGhostText.foreground'),
        fontStyle: 'italic'
      }
    });

    editor.setDecorations(this.ghostDecoration, [{
      range: new vscode.Range(line.range.end, line.range.end)
    }]);
  }

  /** Updates the status bar item with current suggestions. */
  private updateStatusBar(suggestions: ShortcutDefinition[]): void {
    if (suggestions.length === 0) {
      this.statusBarItem.hide();
      return;
    }

    if (this.config.statusBarMode === 'expanded') {
      // Expanded: show multiple shortcuts
      const text = suggestions
        .slice(0, 3)
        .map(s => `[${s.keys}] ${this.truncate(s.description, 12)}`)
        .join(' | ');
      this.statusBarItem.text = `$(keyboard) ${text}`;
    } else {
      // Compact: show only top shortcut
      const top = suggestions[0];
      this.statusBarItem.text = `$(keyboard) ${top.keys}`;
    }

    this.statusBarItem.tooltip = this.buildStatusBarTooltip(suggestions);
    this.statusBarItem.show();
  }

  /** Truncates text to a maximum length, adding ellipsis if needed. */
  private truncate(text: string, maxLen: number): string {
    if (text.length <= maxLen) return text;
    return text.slice(0, maxLen - 1) + '…';
  }

  /** Builds a markdown tooltip for the status bar item. */
  private buildStatusBarTooltip(suggestions: ShortcutDefinition[]): vscode.MarkdownString {
    const md = new vscode.MarkdownString();
    md.isTrusted = true;
    md.supportHtml = true;

    md.appendMarkdown('### Shortcuts\n\n');

    for (const s of suggestions.slice(0, 6)) {
      md.appendMarkdown(`\`${s.keys}\`  ${s.description}\n\n`);
    }

    md.appendMarkdown('---\n');
    md.appendMarkdown('*Click or `Ctrl+Shift+K` for more*');

    return md;
  }

  /** Formats suggestions with aligned keys for vertical display. */
  private formatAligned(suggestions: ShortcutDefinition[]): string[] {
    const maxKeyLen = Math.max(...suggestions.map(s => s.keys.length));
    
    return suggestions.map(s => {
      const paddedKey = s.keys.padEnd(maxKeyLen);
      return `${paddedKey}  ${s.description}`;
    });
  }

  /** Clears styles and decorations from the editor. */
  private clearDecorations(editor: vscode.TextEditor): void {
    // Clear vertical decorations
    for (const [, decoration] of this.verticalDecorations) {
      editor.setDecorations(decoration, []);
      decoration.dispose();
    }
    this.verticalDecorations.clear();

    // Clear compact decoration
    if (this.compactDecoration) {
      editor.setDecorations(this.compactDecoration, []);
      this.compactDecoration.dispose();
      this.compactDecoration = undefined;
    }

    // Clear ghost decoration
    if (this.ghostDecoration) {
      editor.setDecorations(this.ghostDecoration, []);
      this.ghostDecoration.dispose();
      this.ghostDecoration = undefined;
    }
  }

  /** Clears all hints and timers for a given editor. */
  private clearAll(editor: vscode.TextEditor): void {
    this.clearDecorations(editor);
    if (this.fadeTimeout) {
      clearTimeout(this.fadeTimeout);
      this.fadeTimeout = undefined;
    }
  }

  /** Force clear all hints (e.g., on cursor move to new position) */
  clear(): void {
    if (this.currentEditor) {
      this.clearAll(this.currentEditor);
    }
  }

  /** Toggle hints on/off */
  toggle(): void {
    this.enabled = !this.enabled;
    if (!this.enabled) {
      this.clear();
      this.statusBarItem.hide();
    }
  }

  /** Check if hints are enabled */
  isEnabled(): boolean {
    return this.enabled;
  }

  /** Get current display mode */
  getMode(): DisplayMode {
    return this.currentMode;
  }

  /** Cycle through display modes */
  cycleMode(): void {
    const modes: DisplayMode[] = ['vertical', 'compact', 'ghost', 'none'];
    const currentIndex = modes.indexOf(this.config.preferredMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    this.config.preferredMode = modes[nextIndex];
    
    // Re-render with new mode
    if (this.currentEditor && this.currentSuggestions.length > 0) {
      this.update(this.currentEditor, this.currentSuggestions);
    }
  }

  /** Set preferred display mode */
  setMode(mode: DisplayMode): void {
    this.config.preferredMode = mode;
  }

  /** Update configuration */
  setConfig(config: Partial<HintManagerConfig>): void {
    this.config = { ...this.config, ...config };
  }

  /** Get current configuration */
  getConfig(): HintManagerConfig {
    return { ...this.config };
  }

  /** Update theme */
  setTheme(theme: Partial<HintTheme>): void {
    this.config.theme = { ...this.config.theme, ...theme };
  }

  /** Cleanup */
  dispose(): void {
    if (this.fadeTimeout) {
      clearTimeout(this.fadeTimeout);
    }
    
    for (const [, decoration] of this.verticalDecorations) {
      decoration.dispose();
    }
    
    this.compactDecoration?.dispose();
    this.ghostDecoration?.dispose();
    this.statusBarItem.dispose();
  }
}

/**
 * Creates a configured hint manager instance and registers commands.
 */
export function createHintManager(
  context: vscode.ExtensionContext,
  config?: Partial<HintManagerConfig>
): HintManager {
  const manager = new HintManager(config);

  // Cycle hint mode command
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.cycleHintMode', () => {
      manager.cycleMode();
      vscode.window.showInformationMessage(`Oukeyji hint mode: ${manager.getConfig().preferredMode}`);
    })
  );

  // Toggle hints command
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.toggleHints', () => {
      manager.toggle();
      const state = manager.isEnabled() ? 'enabled' : 'disabled';
      vscode.window.showInformationMessage(`Oukeyji hints ${state}`);
    })
  );

  // Add to disposables
  context.subscriptions.push(manager);

  return manager;
}

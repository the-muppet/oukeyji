/**
 * Context detection for Oukeyji Board.
 * Analyzes editor state to determine which shortcut contexts are active.
 */
import * as vscode from 'vscode';
import { ContextType } from '../shortcuts/definitions';
import { analyzeSymbol, isCallable, isType, SymbolInfo } from './symbol-analyzer';

/** Result of context detection with active context types and details. */
export interface DetectedContext {
  types: ContextType[];
  details: {
    hasSelection: boolean;
    isWordSelection: boolean;
    selectionCount: number;
    hasSymbol: boolean;
    symbolInfo?: SymbolInfo;
    hasDiagnostic: boolean;
    diagnosticSeverity?: vscode.DiagnosticSeverity;
    isInDiffEditor: boolean;
    recentPaste: boolean;
    language: string;
    inString: boolean;
    inComment: boolean;
  };
}

/** Cached symbol analysis result. */
interface SymbolCache {
  uri: string;
  position: string;
  version: number;
  result: SymbolInfo | null;
  timestamp: number;
}

/**
 * Detects the current editing context based on cursor position,
 * selection state, diagnostics, and recent actions.
 */
export class ContextDetector {
  private lastPasteTime: number = 0;
  private readonly pasteTimeout: number = 3000;
  private symbolCache: SymbolCache | null = null;
  private readonly cacheTtl: number = 500; // Cache valid for 500ms

  /** Marks a paste event occurred (called by extension on large insertions). */
  markPaste(): void {
    this.lastPasteTime = Date.now();
  }

  /**
   * Analyzes the editor state and returns all active context types.
   * Queries LSP for symbol information asynchronously with caching.
   */
  async detect(editor: vscode.TextEditor): Promise<DetectedContext> {
    const types: ContextType[] = [];
    const selection = editor.selection;
    const selections = editor.selections;
    const document = editor.document;
    const position = selection.active;

    // Language context
    const language = document.languageId;
    types.push(`lang-${language}` as ContextType);

    // Token context (string, comment, regex)
    const tokenContext = await this.detectTokenContext(document, position);
    const inString = tokenContext === 'string';
    const inComment = tokenContext === 'comment';

    if (inString) types.push('in-string');
    if (inComment) types.push('in-comment');
    if (tokenContext === 'regex') types.push('in-regex');

    // Selection analysis
    const hasSelection = !selection.isEmpty;
    const selectionCount = selections.length;
    const isMultiCursor = selectionCount > 1;

    let isWordSelection = false;
    if (hasSelection && !isMultiCursor) {
      const selectedText = document.getText(selection);
      const wordRange = document.getWordRangeAtPosition(selection.start);
      if (wordRange) {
        const wordText = document.getText(wordRange);
        isWordSelection = selectedText === wordText || /^\w+$/.test(selectedText);
      }
    }

    if (isMultiCursor) {
      types.push('multicursor');
    } else if (isWordSelection) {
      types.push('selection-word');
      types.push('selection');
    } else if (hasSelection) {
      types.push('selection');
    }

    // Symbol detection via LSP (cached)
    let hasSymbol = false;
    let symbolInfo: SymbolInfo | undefined;

    // Skip symbol detection if in string/comment (unlikely to be useful)
    if (!inString && !inComment) {
      const wordRange = document.getWordRangeAtPosition(position);
      if (wordRange) {
        symbolInfo = await this.getCachedSymbolInfo(document, position) ?? undefined;

        if (symbolInfo) {
          hasSymbol = symbolInfo.hasDefinition || symbolInfo.hasReferences;

          if (hasSymbol) {
            types.push('symbol');

            if (symbolInfo.symbolKind !== undefined) {
              if (isCallable(symbolInfo.symbolKind)) {
                types.push('symbol-function');
              }
              if (isType(symbolInfo.symbolKind)) {
                types.push('symbol-class');
              }
            }

            if (symbolInfo.hasImplementations) {
              types.push('symbol-has-impl');
            }
            if (symbolInfo.hasReferences) {
              types.push('symbol-has-refs');
            }

            if (symbolInfo.isAtDefinition) {
              types.push('symbol-definition');
            } else {
              types.push('symbol-reference');
            }
          }
        }
      }
    }

    // Diagnostic detection
    const diagnostics = vscode.languages.getDiagnostics(document.uri);
    let hasDiagnostic = false;
    let diagnosticSeverity: vscode.DiagnosticSeverity | undefined;

    for (const diag of diagnostics) {
      if (diag.range.contains(position) || diag.range.start.line === position.line) {
        hasDiagnostic = true;
        if (diagnosticSeverity === undefined || diag.severity < diagnosticSeverity) {
          diagnosticSeverity = diag.severity;
        }
      }
    }

    if (hasDiagnostic) {
      types.push('diagnostic');
    }

    // Diff editor detection
    const isInDiffEditor = editor.viewColumn !== undefined &&
      vscode.window.tabGroups.activeTabGroup.activeTab?.input instanceof vscode.TabInputTextDiff;

    if (isInDiffEditor) {
      types.push('diff');
    }

    // Recent paste detection
    const recentPaste = Date.now() - this.lastPasteTime < this.pasteTimeout;
    if (recentPaste) {
      types.push('paste');
    }

    if (types.length === 0) {
      types.push('none');
    }

    return {
      types,
      details: {
        hasSelection,
        isWordSelection,
        selectionCount,
        hasSymbol,
        symbolInfo,
        hasDiagnostic,
        diagnosticSeverity,
        isInDiffEditor,
        recentPaste,
        language,
        inString,
        inComment
      }
    };
  }

  /** Returns cached symbol info if valid, otherwise fetches fresh. */
  private async getCachedSymbolInfo(
    document: vscode.TextDocument,
    position: vscode.Position
  ): Promise<SymbolInfo | null> {
    const uri = document.uri.toString();
    const posKey = `${position.line}:${position.character}`;
    const version = document.version;
    const now = Date.now();

    if (
      this.symbolCache &&
      this.symbolCache.uri === uri &&
      this.symbolCache.position === posKey &&
      this.symbolCache.version === version &&
      now - this.symbolCache.timestamp < this.cacheTtl
    ) {
      return this.symbolCache.result;
    }

    const result = await analyzeSymbol(document, position);

    this.symbolCache = {
      uri,
      position: posKey,
      version,
      result,
      timestamp: now
    };

    return result;
  }

  /** Detects if cursor is inside a string, comment, or regex using semantic tokens. */
  private async detectTokenContext(
    document: vscode.TextDocument,
    position: vscode.Position
  ): Promise<'string' | 'comment' | 'regex' | null> {
    try {
      const legend = await vscode.commands.executeCommand<vscode.SemanticTokensLegend>(
        'vscode.provideDocumentSemanticTokensLegend',
        document.uri
      );

      if (!legend) return this.detectTokenContextFallback(document, position);

      const tokens = await vscode.commands.executeCommand<vscode.SemanticTokens>(
        'vscode.provideDocumentSemanticTokens',
        document.uri
      );

      if (!tokens || !tokens.data) return this.detectTokenContextFallback(document, position);

      // Parse semantic tokens to find token at position
      let line = 0;
      let char = 0;

      for (let i = 0; i < tokens.data.length; i += 5) {
        const deltaLine = tokens.data[i];
        const deltaChar = tokens.data[i + 1];
        const length = tokens.data[i + 2];
        const tokenType = tokens.data[i + 3];

        line += deltaLine;
        if (deltaLine > 0) char = deltaChar;
        else char += deltaChar;

        // Check if position is within this token
        if (line === position.line && char <= position.character && position.character < char + length) {
          const typeName = legend.tokenTypes[tokenType];
          if (typeName === 'string') return 'string';
          if (typeName === 'comment') return 'comment';
          if (typeName === 'regexp') return 'regex';
        }

        if (line > position.line) break;
      }

      return null;
    } catch {
      return this.detectTokenContextFallback(document, position);
    }
  }

  /** Fallback token detection using simple heuristics. */
  private detectTokenContextFallback(
    document: vscode.TextDocument,
    position: vscode.Position
  ): 'string' | 'comment' | null {
    const line = document.lineAt(position.line).text;
    const beforeCursor = line.substring(0, position.character);

    // Simple comment detection
    if (beforeCursor.includes('//')) return 'comment';
    if (beforeCursor.includes('#') && ['python', 'ruby', 'shellscript', 'yaml'].includes(document.languageId)) {
      return 'comment';
    }

    // Simple string detection (count quotes)
    const singleQuotes = (beforeCursor.match(/'/g) || []).length;
    const doubleQuotes = (beforeCursor.match(/"/g) || []).length;
    const backticks = (beforeCursor.match(/`/g) || []).length;

    if (singleQuotes % 2 === 1 || doubleQuotes % 2 === 1 || backticks % 2 === 1) {
      return 'string';
    }

    return null;
  }
}

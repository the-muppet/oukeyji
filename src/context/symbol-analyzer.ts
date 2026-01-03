/**
 * LSP-based symbol analysis for Oukeyji Board.
 * Queries VS Code's language services to determine symbol properties.
 * Includes safeguards to prevent TypeScript server crashes.
 */
import * as vscode from 'vscode';

/** Information about a symbol at a given position. */
export interface SymbolInfo {
  hasDefinition: boolean;
  hasReferences: boolean;
  hasImplementations: boolean;
  hasTypeDefinition: boolean;
  canRename: boolean;
  isAtDefinition: boolean;
  symbolKind?: vscode.SymbolKind;
  symbolName?: string;
  hoverText?: string;
}

/** Languages that support the implementation provider without issues. */
const IMPL_SUPPORTED_LANGUAGES = new Set([
  'typescript',
  'typescriptreact',
  'javascript',
  'javascriptreact',
  'java',
  'csharp',
  'go',
  'rust'
]);

/** Symbol kinds that can have implementations (interfaces, abstract classes, methods). */
const IMPL_SYMBOL_KINDS = new Set([
  vscode.SymbolKind.Interface,
  vscode.SymbolKind.Class,
  vscode.SymbolKind.Method,
  vscode.SymbolKind.Function
]);

/** Common keywords that trigger TS server issues when queried. */
const KEYWORD_PATTERN = /^(if|else|for|while|do|switch|case|break|continue|return|throw|try|catch|finally|new|delete|typeof|instanceof|void|in|of|let|const|var|function|class|interface|type|enum|extends|implements|import|export|from|as|default|async|await|yield|static|public|private|protected|readonly|abstract|get|set|true|false|null|undefined|this|super)$/;

/**
 * Analyzes the symbol at the given position using LSP providers.
 * Uses defensive strategies to avoid TS server crashes.
 * @returns Symbol information or null if no symbol at position
 */
export async function analyzeSymbol(
  document: vscode.TextDocument,
  position: vscode.Position
): Promise<SymbolInfo | null> {
  const wordRange = document.getWordRangeAtPosition(position);
  if (!wordRange) return null;

  const word = document.getText(wordRange);

  // Skip keywords and obviously non-symbol tokens
  if (!isLikelyIdentifier(word)) {
    return null;
  }

  const uri = document.uri;
  const languageId = document.languageId;

  const info: SymbolInfo = {
    hasDefinition: false,
    hasReferences: false,
    hasImplementations: false,
    hasTypeDefinition: false,
    canRename: false,
    isAtDefinition: false
  };

  // Get document symbols first to determine symbol kind
  // This helps us decide which providers to call
  const documentSymbols = await safeExecuteWithTimeout<vscode.DocumentSymbol[]>(
    'vscode.executeDocumentSymbolProvider',
    2000,
    uri
  );

  let symbolKind: vscode.SymbolKind | undefined;
  if (documentSymbols) {
    const symbol = findSymbolAtPosition(documentSymbols, position);
    if (symbol) {
      info.symbolKind = symbol.kind;
      info.symbolName = symbol.name;
      symbolKind = symbol.kind;
    }
  }

  // Determine which providers to call based on context
  const shouldQueryImplementations =
    IMPL_SUPPORTED_LANGUAGES.has(languageId) &&
    (symbolKind === undefined || IMPL_SYMBOL_KINDS.has(symbolKind));

  // Query providers in parallel with individual error handling
  const [definitions, references, typeDefinitions, hover] = await Promise.all([
    safeExecuteWithTimeout<vscode.Location[]>('vscode.executeDefinitionProvider', 2000, uri, position),
    safeExecuteWithTimeout<vscode.Location[]>('vscode.executeReferenceProvider', 2000, uri, position),
    safeExecuteWithTimeout<vscode.Location[]>('vscode.executeTypeDefinitionProvider', 2000, uri, position),
    safeExecuteWithTimeout<vscode.Hover[]>('vscode.executeHoverProvider', 2000, uri, position)
  ]);

  // Only query implementations for appropriate symbols
  let implementations: vscode.Location[] | undefined;
  if (shouldQueryImplementations) {
    implementations = await safeExecuteWithTimeout<vscode.Location[]>(
      'vscode.executeImplementationProvider',
      2000,
      uri,
      position
    );
  }

  info.hasDefinition = (definitions?.length ?? 0) > 0;
  info.hasReferences = (references?.length ?? 0) > 0;
  info.hasImplementations = (implementations?.length ?? 0) > 0;
  info.hasTypeDefinition = (typeDefinitions?.length ?? 0) > 0;

  // Determine if cursor is at the definition site (not a reference)
  if (definitions && definitions.length > 0) {
    for (const def of definitions) {
      const defUri = def instanceof vscode.Location ? def.uri : (def as vscode.LocationLink).targetUri;
      const defRange = def instanceof vscode.Location ? def.range : (def as vscode.LocationLink).targetSelectionRange ?? (def as vscode.LocationLink).targetRange;
      if (defUri.toString() === uri.toString() && defRange.contains(position)) {
        info.isAtDefinition = true;
        break;
      }
    }
  }

  // Extract hover text for display
  if (hover && hover.length > 0) {
    const contents = hover[0].contents;
    if (Array.isArray(contents) && contents.length > 0) {
      const first = contents[0];
      if (typeof first === 'string') {
        info.hoverText = first;
      } else if ('value' in first) {
        info.hoverText = first.value;
      }
    }
  }

  // Check rename capability (only for actual identifiers)
  if (info.hasDefinition || info.hasReferences) {
    try {
      const renameResult = await vscode.commands.executeCommand<vscode.WorkspaceEdit>(
        'vscode.executeDocumentRenameProvider',
        uri,
        position,
        'test_rename_check'
      );
      info.canRename = renameResult !== undefined;
    } catch {
      info.canRename = false;
    }
  }

  return info;
}

/**
 * Checks if a word is likely a valid identifier vs a keyword or literal.
 */
function isLikelyIdentifier(word: string): boolean {
  if (!word || word.length === 0) return false;

  // Skip keywords
  if (KEYWORD_PATTERN.test(word)) return false;

  // Skip numbers
  if (/^\d/.test(word)) return false;

  // Skip very short tokens that are unlikely to be meaningful
  if (word.length === 1 && !/[a-zA-Z_$]/.test(word)) return false;

  return true;
}

/**
 * Executes a VS Code command with timeout protection.
 * Returns undefined on error or timeout.
 */
async function safeExecuteWithTimeout<T>(
  command: string,
  timeoutMs: number,
  ...args: unknown[]
): Promise<T | undefined> {
  try {
    return await Promise.race([
      vscode.commands.executeCommand<T>(command, ...args),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), timeoutMs))
    ]);
  } catch {
    return undefined;
  }
}

/** Recursively finds the most specific symbol containing the position. */
function findSymbolAtPosition(
  symbols: vscode.DocumentSymbol[],
  position: vscode.Position
): vscode.DocumentSymbol | undefined {
  for (const symbol of symbols) {
    if (symbol.range.contains(position)) {
      if (symbol.children.length > 0) {
        const child = findSymbolAtPosition(symbol.children, position);
        if (child) return child;
      }
      return symbol;
    }
  }
  return undefined;
}

/** Returns true if the symbol kind represents a callable (function, method, constructor). */
export function isCallable(kind: vscode.SymbolKind): boolean {
  return [
    vscode.SymbolKind.Function,
    vscode.SymbolKind.Method,
    vscode.SymbolKind.Constructor
  ].includes(kind);
}

/** Returns true if the symbol kind represents a type (class, interface, enum, etc). */
export function isType(kind: vscode.SymbolKind): boolean {
  return [
    vscode.SymbolKind.Class,
    vscode.SymbolKind.Interface,
    vscode.SymbolKind.Enum,
    vscode.SymbolKind.Struct,
    vscode.SymbolKind.TypeParameter
  ].includes(kind);
}

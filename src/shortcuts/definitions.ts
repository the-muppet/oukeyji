/**
 * Shortcut definitions and context matching for Oukeyji Board.
 */
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

/** A keyboard shortcut with associated command and contexts. */
export interface ShortcutDefinition {
  id: string;
  keys: string;
  description: string;
  command: string;
  contexts: ContextType[];
  priority: number;
  category?: 'navigation' | 'selection' | 'refactor' | 'diagnostic' | 'search' | 'editing';
}

/**
 * Context types that determine which shortcuts are suggested.
 * Detected by ContextDetector based on editor state.
 */
export type ContextType =
  // Symbol contexts
  | 'symbol'                // Any navigable symbol
  | 'symbol-function'       // Function or method
  | 'symbol-class'          // Class or interface
  | 'symbol-has-impl'       // Has implementations (interface/abstract)
  | 'symbol-has-refs'       // Has references
  | 'symbol-definition'     // At the definition site
  | 'symbol-reference'      // At a reference/call site
  // Selection contexts
  | 'selection'             // Any text selected
  | 'selection-word'        // Single word selected
  // Token contexts
  | 'in-string'             // Inside a string literal
  | 'in-comment'            // Inside a comment
  | 'in-regex'              // Inside a regex literal
  // Editor state
  | 'diagnostic'            // On/near a diagnostic
  | 'multicursor'           // Multiple cursors active
  | 'paste'                 // Recent paste operation
  | 'diff'                  // In diff editor
  // Language-specific (prefix with lang-)
  | `lang-${string}`        // e.g., 'lang-typescript', 'lang-python'
  | 'none';                 // Default context

export const shortcuts: ShortcutDefinition[] = [
  // Symbol navigation - context-aware based on definition vs reference
  {
    id: 'goto-definition',
    keys: 'F12',
    description: 'Go to Definition',
    command: 'editor.action.revealDefinition',
    contexts: ['symbol-reference'],  // Most useful when on a reference/call
    priority: 100,
    category: 'navigation'
  },
  {
    id: 'find-references',
    keys: 'Shift+F12',
    description: 'Find All References',
    command: 'editor.action.goToReferences',
    contexts: ['symbol-definition', 'symbol-has-refs'],  // Most useful when on definition
    priority: 100,
    category: 'navigation'
  },
  {
    id: 'goto-implementations',
    keys: 'Ctrl+F12',
    description: 'Go to Implementations',
    command: 'editor.action.goToImplementation',
    contexts: ['symbol-has-impl', 'symbol-definition'],
    priority: 95,
    category: 'navigation'
  },
  {
    id: 'peek-definition',
    keys: 'Alt+F12',
    description: 'Peek Definition',
    command: 'editor.action.peekDefinition',
    contexts: ['symbol-reference'],  // Useful when on a reference
    priority: 85,
    category: 'navigation'
  },
  {
    id: 'rename-symbol',
    keys: 'F2',
    description: 'Rename Symbol',
    command: 'editor.action.rename',
    contexts: ['symbol-definition', 'symbol'],  // Best done at definition
    priority: 90,
    category: 'refactor'
  },
  {
    id: 'goto-type-definition',
    keys: 'Ctrl+Shift+F12',
    description: 'Go to Type Definition',
    command: 'editor.action.goToTypeDefinition',
    contexts: ['symbol-reference', 'symbol-function'],
    priority: 75,
    category: 'navigation'
  },

  // Selection context - word selected
  {
    id: 'add-selection-next',
    keys: 'Ctrl+D',
    description: 'Add Next Occurrence',
    command: 'editor.action.addSelectionToNextFindMatch',
    contexts: ['selection-word'],
    priority: 95,
    category: 'selection'
  },
  {
    id: 'select-all-occurrences',
    keys: 'Ctrl+Shift+L',
    description: 'Select All Occurrences',
    command: 'editor.action.selectHighlights',
    contexts: ['selection-word', 'selection'],
    priority: 90,
    category: 'selection'
  },

  // Selection context - any selection
  {
    id: 'find-replace',
    keys: 'Ctrl+H',
    description: 'Find and Replace',
    command: 'editor.action.startFindReplaceAction',
    contexts: ['selection'],
    priority: 80,
    category: 'search'
  },
  {
    id: 'format-selection',
    keys: 'Ctrl+K Ctrl+F',
    description: 'Format Selection',
    command: 'editor.action.formatSelection',
    contexts: ['selection', 'paste'],
    priority: 75,
    category: 'editing'
  },
  {
    id: 'cursor-line-ends',
    keys: 'Ctrl+Shift+I',
    description: 'Add Cursors to Line Ends',
    command: 'editor.action.insertCursorAtEndOfEachLineSelected',
    contexts: ['selection'],
    priority: 70,
    category: 'selection'
  },

  // Multi-cursor context
  {
    id: 'undo-cursor',
    keys: 'Ctrl+U',
    description: 'Undo Last Cursor',
    command: 'cursorUndo',
    contexts: ['multicursor'],
    priority: 100
  },
  {
    id: 'cursor-above',
    keys: 'Ctrl+Alt+Up',
    description: 'Add Cursor Above',
    command: 'editor.action.insertCursorAbove',
    contexts: ['multicursor', 'none'],
    priority: 60
  },
  {
    id: 'cursor-below',
    keys: 'Ctrl+Alt+Down',
    description: 'Add Cursor Below',
    command: 'editor.action.insertCursorBelow',
    contexts: ['multicursor', 'none'],
    priority: 60
  },

  // Diagnostic context
  {
    id: 'quick-fix',
    keys: 'Ctrl+.',
    description: 'Quick Fix',
    command: 'editor.action.quickFix',
    contexts: ['diagnostic'],
    priority: 100
  },
  {
    id: 'next-problem',
    keys: 'F8',
    description: 'Next Problem',
    command: 'editor.action.marker.next',
    contexts: ['diagnostic'],
    priority: 85
  },
  {
    id: 'prev-problem',
    keys: 'Shift+F8',
    description: 'Previous Problem',
    command: 'editor.action.marker.prev',
    contexts: ['diagnostic'],
    priority: 80
  },

  // Search context
  {
    id: 'find',
    keys: 'Ctrl+F',
    description: 'Find',
    command: 'actions.find',
    contexts: ['none'],
    priority: 50
  },
  {
    id: 'find-in-files',
    keys: 'Ctrl+Shift+F',
    description: 'Find in Files',
    command: 'workbench.action.findInFiles',
    contexts: ['selection-word'],
    priority: 70
  },
  {
    id: 'replace-in-files',
    keys: 'Ctrl+Shift+H',
    description: 'Replace in Files',
    command: 'workbench.action.replaceInFiles',
    contexts: ['selection-word'],
    priority: 65
  },

  // Core Navigation
  {
    id: 'quick-open',
    keys: 'Ctrl+P',
    description: 'Quick Open File',
    command: 'workbench.action.quickOpen',
    contexts: ['none'],
    priority: 70,
    category: 'navigation'
  },
  {
    id: 'command-palette',
    keys: 'Ctrl+Shift+P',
    description: 'Command Palette',
    command: 'workbench.action.showCommands',
    contexts: ['none'],
    priority: 65,
    category: 'navigation'
  },
  {
    id: 'goto-symbol',
    keys: 'Ctrl+Shift+O',
    description: 'Go to Symbol in File',
    command: 'workbench.action.gotoSymbol',
    contexts: ['none', 'symbol'],
    priority: 60,
    category: 'navigation'
  },
  {
    id: 'goto-symbol-workspace',
    keys: 'Ctrl+T',
    description: 'Go to Symbol in Workspace',
    command: 'workbench.action.showAllSymbols',
    contexts: ['none'],
    priority: 55,
    category: 'navigation'
  },
  {
    id: 'goto-line',
    keys: 'Ctrl+G',
    description: 'Go to Line',
    command: 'workbench.action.gotoLine',
    contexts: ['none'],
    priority: 50,
    category: 'navigation'
  },
  {
    id: 'go-back',
    keys: 'Alt+Left',
    description: 'Go Back',
    command: 'workbench.action.navigateBack',
    contexts: ['none'],
    priority: 45,
    category: 'navigation'
  },
  {
    id: 'go-forward',
    keys: 'Alt+Right',
    description: 'Go Forward',
    command: 'workbench.action.navigateForward',
    contexts: ['none'],
    priority: 44,
    category: 'navigation'
  },
  {
    id: 'goto-bracket',
    keys: 'Ctrl+Shift+\\',
    description: 'Jump to Matching Bracket',
    command: 'editor.action.jumpToBracket',
    contexts: ['none'],
    priority: 40,
    category: 'navigation'
  },

  // Within File - Folding
  {
    id: 'fold',
    keys: 'Ctrl+Shift+[',
    description: 'Fold Region',
    command: 'editor.fold',
    contexts: ['none'],
    priority: 35,
    category: 'editing'
  },
  {
    id: 'unfold',
    keys: 'Ctrl+Shift+]',
    description: 'Unfold Region',
    command: 'editor.unfold',
    contexts: ['none'],
    priority: 35,
    category: 'editing'
  },
  {
    id: 'fold-all',
    keys: 'Ctrl+K Ctrl+0',
    description: 'Fold All',
    command: 'editor.foldAll',
    contexts: ['none'],
    priority: 30,
    category: 'editing'
  },
  {
    id: 'unfold-all',
    keys: 'Ctrl+K Ctrl+J',
    description: 'Unfold All',
    command: 'editor.unfoldAll',
    contexts: ['none'],
    priority: 30,
    category: 'editing'
  },

  // Line Operations
  {
    id: 'select-line',
    keys: 'Ctrl+L',
    description: 'Select Entire Line',
    command: 'expandLineSelection',
    contexts: ['none'],
    priority: 50,
    category: 'selection'
  },
  {
    id: 'move-line-up',
    keys: 'Alt+Up',
    description: 'Move Line Up',
    command: 'editor.action.moveLinesUpAction',
    contexts: ['none', 'selection'],
    priority: 55,
    category: 'editing'
  },
  {
    id: 'move-line-down',
    keys: 'Alt+Down',
    description: 'Move Line Down',
    command: 'editor.action.moveLinesDownAction',
    contexts: ['none', 'selection'],
    priority: 55,
    category: 'editing'
  },
  {
    id: 'copy-line-up',
    keys: 'Alt+Shift+Up',
    description: 'Copy Line Up',
    command: 'editor.action.copyLinesUpAction',
    contexts: ['none', 'selection'],
    priority: 50,
    category: 'editing'
  },
  {
    id: 'copy-line-down',
    keys: 'Alt+Shift+Down',
    description: 'Copy Line Down',
    command: 'editor.action.copyLinesDownAction',
    contexts: ['none', 'selection'],
    priority: 50,
    category: 'editing'
  },

  // Editor/Tab Navigation
  {
    id: 'cycle-editors',
    keys: 'Ctrl+Tab',
    description: 'Cycle Open Editors',
    command: 'workbench.action.quickOpenPreviousRecentlyUsedEditorInGroup',
    contexts: ['none'],
    priority: 40,
    category: 'navigation'
  },
  {
    id: 'split-editor',
    keys: 'Ctrl+\\',
    description: 'Split Editor',
    command: 'workbench.action.splitEditor',
    contexts: ['none'],
    priority: 35,
    category: 'navigation'
  },
  {
    id: 'close-editor',
    keys: 'Ctrl+W',
    description: 'Close Editor',
    command: 'workbench.action.closeActiveEditor',
    contexts: ['none'],
    priority: 38,
    category: 'navigation'
  },
  {
    id: 'close-all-editors',
    keys: 'Ctrl+K Ctrl+W',
    description: 'Close All Editors',
    command: 'workbench.action.closeAllEditors',
    contexts: ['none'],
    priority: 25,
    category: 'navigation'
  },
  {
    id: 'reopen-editor',
    keys: 'Ctrl+Shift+T',
    description: 'Reopen Closed Editor',
    command: 'workbench.action.reopenClosedEditor',
    contexts: ['none'],
    priority: 42,
    category: 'navigation'
  },

  // Panel/Sidebar
  {
    id: 'toggle-sidebar',
    keys: 'Ctrl+B',
    description: 'Toggle Sidebar',
    command: 'workbench.action.toggleSidebarVisibility',
    contexts: ['none'],
    priority: 30,
    category: 'navigation'
  },
  {
    id: 'toggle-panel',
    keys: 'Ctrl+J',
    description: 'Toggle Panel',
    command: 'workbench.action.togglePanel',
    contexts: ['none'],
    priority: 30,
    category: 'navigation'
  },
  {
    id: 'show-explorer',
    keys: 'Ctrl+Shift+E',
    description: 'Show Explorer',
    command: 'workbench.view.explorer',
    contexts: ['none'],
    priority: 28,
    category: 'navigation'
  },
  {
    id: 'show-search',
    keys: 'Ctrl+Shift+F',
    description: 'Show Search',
    command: 'workbench.view.search',
    contexts: ['none', 'selection-word'],
    priority: 45,
    category: 'search'
  },
  {
    id: 'show-source-control',
    keys: 'Ctrl+Shift+G',
    description: 'Show Source Control',
    command: 'workbench.view.scm',
    contexts: ['none'],
    priority: 25,
    category: 'navigation'
  },
  {
    id: 'show-debug',
    keys: 'Ctrl+Shift+D',
    description: 'Show Debug',
    command: 'workbench.view.debug',
    contexts: ['none'],
    priority: 25,
    category: 'navigation'
  },
  {
    id: 'toggle-terminal',
    keys: 'Ctrl+`',
    description: 'Toggle Terminal',
    command: 'workbench.action.terminal.toggleTerminal',
    contexts: ['none'],
    priority: 35,
    category: 'navigation'
  },

  // Diff context
  {
    id: 'next-change',
    keys: 'Alt+F5',
    description: 'Next Change',
    command: 'workbench.action.editor.nextChange',
    contexts: ['diff'],
    priority: 100
  },
  {
    id: 'prev-change',
    keys: 'Shift+Alt+F5',
    description: 'Previous Change',
    command: 'workbench.action.editor.previousChange',
    contexts: ['diff'],
    priority: 95
  },

  // Paste context
  {
    id: 'format-document',
    keys: 'Shift+Alt+F',
    description: 'Format Document',
    command: 'editor.action.formatDocument',
    contexts: ['paste'],
    priority: 90
  }
];

/** Registry for dynamically added shortcuts (e.g., from extensions). */
const extensionShortcuts: ShortcutDefinition[] = [];

/**
 * Registers shortcuts from an external source (e.g., installed extensions).
 * Uses a registry pattern instead of mutating the built-in array.
 */
export function registerExtensionShortcuts(shortcuts: ShortcutDefinition[]): void {
  extensionShortcuts.push(...shortcuts);
}

/** Clears all registered extension shortcuts. */
export function clearExtensionShortcuts(): void {
  extensionShortcuts.length = 0;
}

/** User-defined shortcut from settings. */
interface CustomShortcut {
  id: string;
  keys: string;
  description: string;
  command: string;
  contexts: ContextType[];
  priority: number;
  category?: ShortcutDefinition['category'];
}

/** Loads custom shortcuts from user settings. */
function getCustomShortcuts(): ShortcutDefinition[] {
  const config = vscode.workspace.getConfiguration('oukeyji');
  const custom = config.get<CustomShortcut[]>('customShortcuts', []);
  return custom.map(c => ({
    id: `custom-${c.id}`,
    keys: c.keys,
    description: c.description,
    command: c.command,
    contexts: c.contexts,
    priority: c.priority,
    category: c.category
  }));
}

/** Workspace shortcut file structure. */
interface WorkspaceShortcutFile {
  shortcuts?: CustomShortcut[];
  priorityOverrides?: Record<string, number>;
  disabledShortcuts?: string[];
}

/** Cache for workspace shortcuts to avoid repeated file reads. */
let workspaceShortcutCache: {
  path: string;
  mtime: number;
  data: WorkspaceShortcutFile;
} | null = null;

/** Loads shortcuts from workspace .vscode/oukeyji.json file. */
function getWorkspaceShortcuts(): WorkspaceShortcutFile {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return {};
  }

  const configPath = path.join(workspaceFolders[0].uri.fsPath, '.vscode', 'oukeyji.json');

  try {
    if (!fs.existsSync(configPath)) {
      return {};
    }

    const stat = fs.statSync(configPath);
    const mtime = stat.mtimeMs;

    // Use cache if file hasn't changed
    if (workspaceShortcutCache && workspaceShortcutCache.path === configPath && workspaceShortcutCache.mtime === mtime) {
      return workspaceShortcutCache.data;
    }

    const content = fs.readFileSync(configPath, 'utf-8');
    // Remove comments (JSON with comments support)
    const cleanContent = content.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const data = JSON.parse(cleanContent) as WorkspaceShortcutFile;

    workspaceShortcutCache = { path: configPath, mtime, data };
    return data;
  } catch (error) {
    console.error('Oukeyji: Failed to load workspace shortcuts:', error);
    return {};
  }
}

/** Loads priority overrides from user settings. */
function getPriorityOverrides(): Record<string, number> {
  const config = vscode.workspace.getConfiguration('oukeyji');
  return config.get<Record<string, number>>('priorityOverrides', {});
}

/** Loads disabled shortcut IDs from user settings. */
function getDisabledShortcuts(): Set<string> {
  const config = vscode.workspace.getConfiguration('oukeyji');
  return new Set(config.get<string[]>('disabledShortcuts', []));
}

/**
 * Returns shortcuts matching the given contexts, sorted by relevance score.
 * Applies user customizations: custom shortcuts, priority overrides, disabled list.
 * Workspace shortcuts (.vscode/oukeyji.json) take precedence over user settings.
 * @param contexts - Active context types from ContextDetector
 * @param maxCount - Maximum shortcuts to return
 */
export function getShortcutsForContexts(contexts: ContextType[], maxCount: number = 3): ShortcutDefinition[] {
  const customShortcuts = getCustomShortcuts();
  const settingsPriorityOverrides = getPriorityOverrides();
  const settingsDisabledShortcuts = getDisabledShortcuts();

  // Load workspace-specific configuration (takes precedence)
  const workspaceConfig = getWorkspaceShortcuts();
  const workspaceShortcuts: ShortcutDefinition[] = (workspaceConfig.shortcuts || []).map(c => ({
    id: `workspace-${c.id}`,
    keys: c.keys,
    description: c.description,
    command: c.command,
    contexts: c.contexts,
    priority: c.priority,
    category: c.category
  }));

  // Merge priority overrides (workspace takes precedence)
  const priorityOverrides = { ...settingsPriorityOverrides, ...workspaceConfig.priorityOverrides };

  // Merge disabled shortcuts
  const disabledShortcuts = new Set([
    ...settingsDisabledShortcuts,
    ...(workspaceConfig.disabledShortcuts || [])
  ]);

  // Combine built-in, extension, settings custom, and workspace shortcuts
  const allShortcuts = [...shortcuts, ...extensionShortcuts, ...customShortcuts, ...workspaceShortcuts];

  const scored = allShortcuts
    .filter(s => !disabledShortcuts.has(s.id))
    .filter(s => s.contexts.some(c => contexts.includes(c)))
    .map(s => {
      // Apply priority override if exists
      const basePriority = priorityOverrides[s.id] ?? s.priority;
      let score = basePriority;

      // Count how many contexts match (more specific = better)
      const matchCount = s.contexts.filter(c => contexts.includes(c)).length;
      score += matchCount * 10;

      // Big boost for specific symbol types (function/class)
      if (contexts.includes('symbol-function') && s.contexts.includes('symbol-function')) {
        score += 25;
      }
      if (contexts.includes('symbol-class') && s.contexts.includes('symbol-class')) {
        score += 25;
      }
      if (contexts.includes('symbol-has-impl') && s.contexts.includes('symbol-has-impl')) {
        score += 20;
      }
      if (contexts.includes('symbol-has-refs') && s.contexts.includes('symbol-has-refs')) {
        score += 15;
      }

      // Boost for base symbol context
      if (contexts.includes('symbol') && s.contexts.includes('symbol')) {
        score += 15;
      }

      // Boost for diagnostic context (errors are urgent)
      if (contexts.includes('diagnostic') && s.contexts.includes('diagnostic')) {
        score += 20;
      }

      return { shortcut: s, score };
    })
    .sort((a, b) => b.score - a.score);

  // Select with category diversity
  const result: ShortcutDefinition[] = [];
  const seenCategories = new Set<string>();
  const seenIds = new Set<string>();

  // First pass: pick top from each category
  for (const { shortcut } of scored) {
    if (result.length >= maxCount) break;
    if (seenIds.has(shortcut.id)) continue;

    const cat = shortcut.category || 'other';
    if (!seenCategories.has(cat)) {
      seenCategories.add(cat);
      seenIds.add(shortcut.id);
      result.push(shortcut);
    }
  }

  // Second pass: fill remaining slots with highest scoring
  for (const { shortcut } of scored) {
    if (result.length >= maxCount) break;
    if (seenIds.has(shortcut.id)) continue;

    seenIds.add(shortcut.id);
    result.push(shortcut);
  }

  return result;
}

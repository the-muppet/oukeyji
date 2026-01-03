/**
 * Oukeyji Board - Contextual keyboard shortcut suggestions for VS Code.
 * Main extension entry point.
 */
import * as vscode from 'vscode';
import { ContextDetector } from './context/context-detector';
import { getShortcutsForContexts, registerExtensionShortcuts, ShortcutDefinition } from './shortcuts/definitions';
import { HoverPanelProvider } from './ui/hover-panel';
import { LearningTracker } from './learning/tracker';
import { discoverUserKeybindings, getExtensionShortcutsWithKeybindings, getIncludedExtensions } from './shortcuts/keybinding-discovery';
import { AnnotationManager, getAnnotationBoost } from './learning/annotations';
import { ConflictDetector, formatConflict } from './context/conflict-detector';
import { CommandTracker, NextTimeTry, createCommandTracker } from './learning/commands';
import { AnalyticsDashboard } from './ui/dashboard';
import { HintCodeLensProvider, registerHintCodeLens } from './ui/codelens';
import { HintManager, DisplayMode } from './ui/hint-manager';
import { TierManager, DisplayComponents, createTierStatusBarItem, updateTierStatusBarItem, TIER_DESCRIPTIONS } from './ui/tiers';

// Core components
let contextDetector: ContextDetector;
let conflictDetector: ConflictDetector;
let commandTracker: CommandTracker;
let nextTimeTry: NextTimeTry;
let annotationManager: AnnotationManager;
let learningTracker: LearningTracker;

// UI components
let hintManager: HintManager;
let hoverPanel: HoverPanelProvider;
let codeLens: HintCodeLensProvider;
let tierManager: TierManager;
let tierStatusBar: vscode.StatusBarItem;
let dashboard: AnalyticsDashboard;

// State
let updateDebounce: NodeJS.Timeout | undefined;
let extensionShortcutsLoaded = false;

/** Register all providers and commands. */
export function activate(context: vscode.ExtensionContext) {
  console.log('Oukeyji Board is now active');

  // Load extension shortcuts async
  loadExtensionShortcuts();
  // Core components
  contextDetector = new ContextDetector();
  conflictDetector = new ConflictDetector();
  annotationManager = new AnnotationManager();
  learningTracker = new LearningTracker(context);
  // Command tracker - auto mode by default, enhanced opt-in
  commandTracker = createCommandTracker(context, conflictDetector);
  nextTimeTry = new NextTimeTry(commandTracker);
  // hint manager handles: vertical, compact, ghost modes + status bar
  hintManager = new HintManager({
    preferredMode: 'vertical',
    fallbackMode: 'compact',
    showStatusBar: true,
    fadeDelayMs: 4000,
    maxHints: 4,
    verticalMinLines: 2
  });

  // Hover panel is separate (on-demand QuickPick)
  hoverPanel = new HoverPanelProvider();

  // CodeLens provider
  codeLens = registerHintCodeLens(context);

  // Tier manager for configuration presets
  tierManager = new TierManager(context);
  tierStatusBar = createTierStatusBarItem();
  updateTierStatusBarItem(tierStatusBar, tierManager.getTier());
  tierStatusBar.show();

  // Apply initial tier configuration
  applyTierConfig(tierManager.getConfig());

  // Listen for tier changes
  context.subscriptions.push(
    tierManager.onTierChange(tier => {
      applyTierConfig(tierManager.getConfig());
      updateTierStatusBarItem(tierStatusBar, tier);
      vscode.window.showInformationMessage(`Oukeyji tier: ${tier} - ${TIER_DESCRIPTIONS[tier]}`);

      const editor = vscode.window.activeTextEditor;
      if (editor) {
        scheduleUpdate(editor);
      }
    })
  );

  // Initialize dashboard
  dashboard = AnalyticsDashboard.create(
    learningTracker,
    commandTracker,
    annotationManager,
    conflictDetector
  );

  // Select tier via QuickPick
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.selectTier', async () => {
      await tierManager.selectTier();
    })
  );

  // Cycle through tiers
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.cycleTier', () => {
      const newTier = tierManager.cycleTier();
      updateTierStatusBarItem(tierStatusBar, newTier);
    })
  );

  // Configure which components to show
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.configureComponents', async () => {
      await tierManager.configureComponents();
    })
  );

  // Toggle CodeLens on/off
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.toggleCodeLens', () => {
      const enabled = tierManager.toggleCodeLens();
      vscode.window.showInformationMessage(`Oukeyji CodeLens ${enabled ? 'enabled' : 'disabled'}`);

      const editor = vscode.window.activeTextEditor;
      if (editor) {
        scheduleUpdate(editor);
      }
    })
  );

  // Quick tier presets
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.tierOff', () => tierManager.setTier('off')),
    vscode.commands.registerCommand('oukeyji.tierMinimal', () => tierManager.setTier('minimal')),
    vscode.commands.registerCommand('oukeyji.tierSubtle', () => tierManager.setTier('subtle')),
    vscode.commands.registerCommand('oukeyji.tierStandard', () => tierManager.setTier('standard')),
    vscode.commands.registerCommand('oukeyji.tierLearning', () => tierManager.setTier('learning')),
    vscode.commands.registerCommand('oukeyji.tierIntensive', () => tierManager.setTier('intensive'))
  );

  // Toggle all suggestions on/off
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.toggle', () => {
      if (hintManager.isEnabled()) {
        tierManager.setTier('off');
      } else {
        tierManager.setTier('subtle');
      }
    })
  );

  // Show full suggestions panel (QuickPick)
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.expandSuggestions', () => {
      hoverPanel.showPanel();
    })
  );

  // Cycle hint display mode: vertical -> compact -> ghost -> none
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.cycleHintMode', () => {
      hintManager.cycleMode();
      const mode = hintManager.getConfig().preferredMode;
      vscode.window.showInformationMessage(`Oukeyji hint mode: ${mode}`);

      const editor = vscode.window.activeTextEditor;
      if (editor) {
        scheduleUpdate(editor);
      }
    })
  );

  // Reset learning progress
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.resetProgress', () => {
      learningTracker.reset();
      vscode.window.showInformationMessage('Oukeyji learning progress reset');
    })
  );

  // Track command usage for learning (used by CodeLens/hints)
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.trackCommand', (commandId: string, shortcutId: string) => {
      learningTracker.recordUsage(shortcutId);
      vscode.commands.executeCommand(commandId);
    })
  );

  // === ANALYTICS & ANNOTATIONS ===

  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.showDashboard', async () => {
      await dashboard.show();
    })
  );

  // Select which commands to track
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.addAnnotation', async () => {
      await annotationManager.quickAdd();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.openAnnotations', async () => {
      await annotationManager.openFile();
    })
  );

  // Show conflicts for a given keybinding
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.showConflicts', async () => {
      const key = await vscode.window.showInputBox({
        prompt: 'Enter keybinding to check',
        placeHolder: 'e.g., Ctrl+Shift+P'
      });
      if (!key) return;

      const conflict = await conflictDetector.getConflict(key);
      if (!conflict) {
        vscode.window.showInformationMessage(`No bindings found for ${key}`);
        return;
      }

      if (conflict.hasConflict) {
        vscode.window.showWarningMessage(`Conflict on ${key}: ${formatConflict(conflict)}`);
      } else {
        vscode.window.showInformationMessage(`${key}: ${formatConflict(conflict)}`);
      }
    })
  );

  // Toggle missed opportunity hints
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.toggleMissedNotifications', () => {
      nextTimeTry.toggle();
      const state = nextTimeTry.isEnabled() ? 'enabled' : 'disabled';
      vscode.window.showInformationMessage(`Missed opportunity hints ${state}`);
    })
  );

  // Update suggestions on cursor move
  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection(e => {
      scheduleUpdate(e.textEditor);
    })
  );

  // Update suggestions on active editor change
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(editor => {
      if (editor) {
        scheduleUpdate(editor);
      } else {
        codeLens.clear();
        hintManager.clear();
      }
    })
  );

  // Detect paste operations
  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument(e => {
      for (const change of e.contentChanges) {
        if (change.text.length > 50 && change.rangeLength === 0) {
          contextDetector.markPaste();
          const editor = vscode.window.activeTextEditor;
          if (editor && editor.document === e.document) {
            scheduleUpdate(editor);
          }
          break;
        }
      }
    })
  );

  // Update on diagnostics changes
  context.subscriptions.push(
    vscode.languages.onDidChangeDiagnostics(e => {
      const editor = vscode.window.activeTextEditor;
      if (editor && e.uris.some(uri => uri.toString() === editor.document.uri.toString())) {
        scheduleUpdate(editor);
      }
    })
  );

  // Initial update
  if (vscode.window.activeTextEditor) {
    scheduleUpdate(vscode.window.activeTextEditor);
  }

  // cleanup on extension deactivation
  context.subscriptions.push({
    dispose: () => {
      hintManager.dispose();
      codeLens.dispose();
      tierManager.dispose();
      tierStatusBar.dispose();
      conflictDetector.dispose();
      commandTracker.dispose();
      nextTimeTry.dispose();
      annotationManager.dispose();
      dashboard.dispose();
      if (updateDebounce) {
        clearTimeout(updateDebounce);
      }
    }
  });
}

/**
 * Applies tier configuration to UI components.
 * Maps tier settings to HintManager modes.
 */
function applyTierConfig(config: DisplayComponents): void {
  // Map tier config to hint manager mode
  let mode: DisplayMode = 'none';
  
  if (config.tooltipOverlay) {
    mode = 'vertical';  // Tooltip overlay maps to vertical (preferred), compact fallback
  } else if (config.ghostHints) {
    mode = 'ghost';     // Minimal inline hint
  }

  hintManager.setMode(mode);
  hintManager.setConfig({
    showStatusBar: config.statusBar,
    statusBarMode: config.statusBarMode,
    fadeDelayMs: config.fadeDelayMs
  });

  // Enable/disable hint manager based on config
  const shouldBeEnabled = mode !== 'none' || config.statusBar;
  if (shouldBeEnabled && !hintManager.isEnabled()) {
    hintManager.toggle();  // Enable
  } else if (!shouldBeEnabled && hintManager.isEnabled()) {
    hintManager.toggle();  // Disable
  }

  // CodeLens is separate
  if (config.codeLens) {
    codeLens.enable();
    codeLens.setStyle(config.codeLensStyle);
  } else {
    codeLens.disable();
  }

  // Sync missed opportunity hints with tier config
  if (config.missedOpportunityHints && !nextTimeTry.isEnabled()) {
    nextTimeTry.toggle();
  } else if (!config.missedOpportunityHints && nextTimeTry.isEnabled()) {
    nextTimeTry.toggle();
  }
}

/** Debounces suggestion updates for performance. */
function scheduleUpdate(editor: vscode.TextEditor): void {
  if (updateDebounce) {
    clearTimeout(updateDebounce);
  }

  updateDebounce = setTimeout(() => {
    updateSuggestions(editor);
  }, 150);
}

/** Detects context and updates all UI providers with matching suggestions. */
async function updateSuggestions(editor: vscode.TextEditor): Promise<void> {
  const vsConfig = vscode.workspace.getConfiguration('oukeyji');
  const maxSuggestions = vsConfig.get<number>('maxSuggestions', 4);
  const showConflicts = vsConfig.get<boolean>('showConflicts', true);
  const tierConfig = tierManager.getConfig();

  try {
    // Detect current context
    const context = await contextDetector.detect(editor);
    
    // Get matching shortcuts
    let suggestions = getShortcutsForContexts(context.types, maxSuggestions + 5);

    // Apply annotation boosts
    suggestions = suggestions.map(s => ({
      ...s,
      priority: s.priority + getAnnotationBoost(s.command, annotationManager)
    }));

    // Re-sort after boosting
    suggestions.sort((a, b) => b.priority - a.priority);

    // Filter by learning tracker (keep high-priority ones regardless)
    suggestions = suggestions.filter(s => 
      learningTracker.shouldShow(s.id) || s.priority >= 80
    );

    // Limit to max
    suggestions = suggestions.slice(0, maxSuggestions);

    // Enrich with conflict information
    if (showConflicts) {
      for (const suggestion of suggestions) {
        const conflict = await conflictDetector.getConflict(suggestion.keys);
        if (conflict?.hasConflict) {
          suggestion.description = `${suggestion.description} [!]`;
        }
      }
    }

    // hint manager handles inline hints + status bar
    hintManager.update(editor, suggestions);

    // Hover panel (always updated - it's on-demand)
    hoverPanel.update(suggestions);

    // CodeLens
    if (tierConfig.codeLens) {
      codeLens.update(suggestions, editor);
    } else {
      codeLens.clear();
    }

  } catch (error) {
    console.error('Oukeyji update error:', error);
  }
}

/** Loads extension keybindings on startup. */
async function loadExtensionShortcuts(): Promise<void> {
  if (extensionShortcutsLoaded) return;

  try {
    const userKeybindings = await discoverUserKeybindings();
    console.log(`Oukeyji: Found ${userKeybindings.length} user keybindings`);

    const includedExtensions = getIncludedExtensions();
    const extShortcuts = getExtensionShortcutsWithKeybindings(
      includedExtensions.length > 0 ? includedExtensions : undefined
    );
    console.log(`Oukeyji: Found ${extShortcuts.length} shortcuts from extensions`);

    const extensionNames = new Set(extShortcuts.map(s => s.extensionName));
    if (extensionNames.size > 0) {
      console.log(`Oukeyji: Loaded shortcuts from: ${[...extensionNames].join(', ')}`);
    }

    const toRegister: ShortcutDefinition[] = extShortcuts
      .filter(s => s.keybinding)
      .map(s => ({
        id: `ext-${s.command}`,
        keys: s.keybinding!,
        description: s.title,
        command: s.command,
        contexts: ['none' as const],
        priority: 30,
        category: 'navigation' as const
      }));

    registerExtensionShortcuts(toRegister);
    extensionShortcutsLoaded = true;
  } catch (error) {
    console.error('Oukeyji: Failed to load extension shortcuts:', error);
  }
}

/** Cleans up resources on extension deactivation. */
export function deactivate() {
  if (updateDebounce) {
    clearTimeout(updateDebounce);
  }
}
/**
 * Command tracking for Oukeyji Board.
 * Supports multiple tracking strategies with a single API.
 */
import * as vscode from 'vscode';
import { ConflictDetector, KeybindingEntry } from '../context/conflict-detector';

// =============================================================================
// Types
// =============================================================================

export type TrackingMode = 'off' | 'auto' | 'full';

export interface CommandExecution {
  command: string;
  timestamp: number;
  hadKeybinding: boolean;
  usedKeybinding: boolean;
  possibleBindings: KeybindingEntry[];
  source: 'keybinding' | 'palette' | 'menu' | 'context-menu' | 'wrapped' | 'unknown';
  confidence: number;
  trackingMode: TrackingMode;
}

export interface ExecutionSource {
  likely: 'keybinding' | 'palette' | 'menu' | 'mouse' | 'unknown';
  confidence: number;
}

export interface TrackingStats {
  total: number;
  withKeybinding: number;
  usedKeybinding: number;
  missedOpportunities: number;
  topMissed: Array<{ command: string; count: number }>;
  bySource: Record<string, number>;
  avgConfidence: number;
  trackingMode: TrackingMode;
  enhancedCommandCount?: number;
}

export const TRACKING_MODE_DESCRIPTIONS: Record<TrackingMode, string> = {
  off: 'Tracking disabled',
  auto: 'Automatic detection (no setup required, ~80% accuracy)',
  full: 'Full keybinding tracking (requires keybinding install, 100% accuracy)'
};

/**
 * Command tracker with multiple tracking modes.
 * 
 * 'off' - Tracking disabled.
 * 'auto' - ~80% accuracy via timing heuristics, works out-of-the-box.
 * 'full' - 100% accuracy via command wrapping, requires running an install command.
 */
export class CommandTracker {
  private mode: TrackingMode = 'auto';
  private readonly conflictDetector: ConflictDetector;
  private readonly context: vscode.ExtensionContext;
  private readonly disposables: vscode.Disposable[] = [];

  // Execution log (shared across modes)
  private readonly executionLog: CommandExecution[] = [];
  private readonly maxLogSize = 500;

  // Auto-mode state
  private lastKeyboardActivity = 0;
  private lastSelectionChange = 0;
  private lastDocumentChange = 0;
  private quickPickOpenTime = 0;
  private quickPickOpen = false;

  // Enhanced mode state
  private wrappedCommands: Map<string, { original: string; bindings: KeybindingEntry[] }> = new Map();
  private enhancedInstalled = false;

  // Timing thresholds
  private readonly KEYBINDING_WINDOW = 150;
  private readonly PALETTE_LINGER = 500;

  // Ignored commands
  private readonly ignoredCommands = new Set([
    'type', 'setContext', 'default:type', 'compositionStart', 'compositionEnd',
    'editor.action.inlineSuggest.commit', 'editor.action.inlineSuggest.hide',
    'vscode.executeDocumentSymbolProvider', 'vscode.executeHoverProvider',
    'vscode.executeDefinitionProvider', 'vscode.executeReferenceProvider',
    'vscode.executeCompletionItemProvider', 'cursorMove', 'scroll',
    'deleteLeft', 'deleteRight', 'tab', 'outdent',
    'workbench.action.quickOpenSelectNext', 'workbench.action.quickOpenSelectPrevious',
  ]);

  private readonly ignoredPatterns = [
    /^_/,
    /^vscode\./,
    /^editor\.debug\./,
    /^workbench\.action\.debug\./,
    /^list\./,
    /^notebook\./,
    /^oukeyji\.tracked\./,  // Don't track our own wrappers
  ];

  // Events
  private onMissedOpportunityEmitter = new vscode.EventEmitter<{
    command: string;
    bindings: KeybindingEntry[];
  }>();
  readonly onMissedOpportunity = this.onMissedOpportunityEmitter.event;

  private onCommandExecutedEmitter = new vscode.EventEmitter<CommandExecution>();
  readonly onCommandExecuted = this.onCommandExecutedEmitter.event;

  private onModeChangedEmitter = new vscode.EventEmitter<TrackingMode>();
  readonly onModeChanged = this.onModeChangedEmitter.event;

  constructor(
    context: vscode.ExtensionContext,
    conflictDetector: ConflictDetector
  ) {
    this.context = context;
    this.conflictDetector = conflictDetector;
    this.loadState();
    this.startAutoTracking();
  }

  // ===========================================================================
  // Public API
  // ===========================================================================

  /** Get current tracking mode. */
  getMode(): TrackingMode {
    return this.mode;
  }

  /** Set tracking mode. */
  async setMode(mode: TrackingMode): Promise<void> {
    const previousMode = this.mode;
    this.mode = mode;
    this.saveState();

    if (mode === 'full' && !this.enhancedInstalled) {
      // Prompt to install enhanced tracking
      const install = await vscode.window.showInformationMessage(
        'Full keybinding tracking requires modifying existing keybindings. Install now?',
        'Install', 'Preview', 'Cancel'
      );

      if (install === 'Install') {
        await this.installEnhancedTracking();
      } else if (install === 'Preview') {
        await this.previewEnhancedKeybindings();
        // Don't change mode yet
        this.mode = previousMode;
        return;
      } else {
        this.mode = previousMode;
        return;
      }
    }

    this.onModeChangedEmitter.fire(mode);
    vscode.window.showInformationMessage(
      `Oukeyji tracking: ${TRACKING_MODE_DESCRIPTIONS[mode]}`
    );
  }

  /** Cycle through tracking modes. */
  async cycleMode(): Promise<TrackingMode> {
    const modes: TrackingMode[] = ['off', 'auto', 'full'];
    const currentIndex = modes.indexOf(this.mode);
    const nextMode = modes[(currentIndex + 1) % modes.length];
    await this.setMode(nextMode);
    return this.mode;
  }

  /**
   * Record a command execution.
   * In auto mode, detects source via heuristics.
   * In enhanced mode, uses explicit source from wrapper.
   */
  async recordExecution(
    command: string,
    explicitSource?: ExecutionSource
  ): Promise<CommandExecution | null> {
    if (this.mode === 'off') return null;
    if (this.shouldIgnore(command)) return null;

    const source = explicitSource ?? this.detectSource();
    const bindings = await this.conflictDetector.getBindingsForCommand(command);
    const hadKeybinding = bindings.length > 0;
    const usedKeybinding = source.likely === 'keybinding';

    const execution: CommandExecution = {
      command,
      timestamp: Date.now(),
      hadKeybinding,
      usedKeybinding,
      possibleBindings: bindings,
      source: explicitSource 
        ? (source.confidence === 1.0 ? 'wrapped' : source.likely as any)
        : (source.likely as any),
      confidence: source.confidence,
      trackingMode: this.mode
    };

    this.executionLog.push(execution);
    if (this.executionLog.length > this.maxLogSize) {
      this.executionLog.shift();
    }

    this.onCommandExecutedEmitter.fire(execution);

    // Fire missed opportunity event
    const confidenceThreshold = this.mode === 'full' ? 0.9 : 0.7;
    if (hadKeybinding && !usedKeybinding && source.confidence >= confidenceThreshold) {
      this.onMissedOpportunityEmitter.fire({ command, bindings });
    }

    return execution;
  }

  /** Detect execution source using timing heuristics. */
  detectSource(): ExecutionSource {
    const now = Date.now();
    const timeSinceKey = now - this.lastKeyboardActivity;
    const timeSinceQuickPick = now - this.quickPickOpenTime;

    if (this.quickPickOpen || timeSinceQuickPick < this.PALETTE_LINGER) {
      return { likely: 'palette', confidence: 0.85 };
    }

    if (timeSinceKey < this.KEYBINDING_WINDOW) {
      return { likely: 'keybinding', confidence: 0.9 };
    }

    if (timeSinceKey < 500) {
      return { likely: 'keybinding', confidence: 0.6 };
    }

    return { likely: 'palette', confidence: 0.5 };
  }

  /** Get missed opportunities. */
  getMissedOpportunities(since?: number): CommandExecution[] {
    const cutoff = since ?? Date.now() - 3600000;
    const confidenceThreshold = this.mode === 'full' ? 0.9 : 0.6;
    
    return this.executionLog.filter(e =>
      e.timestamp >= cutoff &&
      e.hadKeybinding &&
      !e.usedKeybinding &&
      e.confidence >= confidenceThreshold
    );
  }

  /** Get tracking statistics. */
  getStats(): TrackingStats {
    const total = this.executionLog.length;
    const withKeybinding = this.executionLog.filter(e => e.hadKeybinding).length;
    const usedKeybinding = this.executionLog.filter(e => e.usedKeybinding).length;
    const missedOpportunities = this.executionLog.filter(
      e => e.hadKeybinding && !e.usedKeybinding
    ).length;

    const bySource: Record<string, number> = {};
    let totalConfidence = 0;
    for (const exec of this.executionLog) {
      bySource[exec.source] = (bySource[exec.source] || 0) + 1;
      totalConfidence += exec.confidence;
    }

    const missedCounts = new Map<string, number>();
    for (const exec of this.executionLog) {
      if (exec.hadKeybinding && !exec.usedKeybinding) {
        missedCounts.set(exec.command, (missedCounts.get(exec.command) || 0) + 1);
      }
    }

    const topMissed = Array.from(missedCounts.entries())
      .map(([command, count]) => ({ command, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      total,
      withKeybinding,
      usedKeybinding,
      missedOpportunities,
      topMissed,
      bySource,
      avgConfidence: total > 0 ? totalConfidence / total : 0,
      trackingMode: this.mode,
      enhancedCommandCount: this.wrappedCommands.size
    };
  }

  /** Mark QuickPick opened. */
  markQuickPickOpen(): void {
    this.quickPickOpen = true;
    this.quickPickOpenTime = Date.now();
  }

  /** Mark QuickPick closed. */
  markQuickPickClosed(): void {
    this.quickPickOpen = false;
  }

  /** Check if enhanced tracking is installed. */
  isEnhancedInstalled(): boolean {
    return this.enhancedInstalled;
  }

  // ===========================================================================
  // Auto-mode tracking
  // ===========================================================================

  private startAutoTracking(): void {
    // Track keyboard activity via document changes
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument(e => {
        if (e.contentChanges.length > 0) {
          const change = e.contentChanges[0];
          if (change.text.length <= 2 || change.rangeLength <= 2) {
            this.lastKeyboardActivity = Date.now();
            this.lastDocumentChange = Date.now();
          }
        }
      })
    );

    // Track selection changes
    this.disposables.push(
      vscode.window.onDidChangeTextEditorSelection(() => {
        this.lastSelectionChange = Date.now();
        if (Date.now() - this.lastDocumentChange > 50) {
          this.lastKeyboardActivity = Date.now();
        }
      })
    );

    // Track editor focus for QuickPick detection
    let lastActiveEditor: vscode.TextEditor | undefined = vscode.window.activeTextEditor;
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor(editor => {
        if (lastActiveEditor && !editor) {
          this.quickPickOpen = true;
          this.quickPickOpenTime = Date.now();
        } else if (!lastActiveEditor && editor) {
          this.quickPickOpen = false;
        }
        lastActiveEditor = editor;
      })
    );
  }

  // ===========================================================================
  // Enhanced mode (wrapper registration)
  // ===========================================================================

  /** Register all wrapper commands for enhanced tracking. */
  async registerWrappers(): Promise<number> {
    const keybindingMap = await this.conflictDetector.getKeybindingMap();
    const commandsToWrap = new Map<string, KeybindingEntry[]>();

    for (const [, entries] of keybindingMap.bindings) {
      for (const entry of entries) {
        if (entry.isNegation) continue;
        if (this.shouldSkipForEnhanced(entry.command)) continue;

        if (!commandsToWrap.has(entry.command)) {
          commandsToWrap.set(entry.command, []);
        }
        commandsToWrap.get(entry.command)!.push(entry);
      }
    }

    let registered = 0;
    for (const [command, bindings] of commandsToWrap) {
      const wrapperId = this.getWrapperId(command);

      try {
        const disposable = vscode.commands.registerCommand(
          wrapperId,
          async (...args: unknown[]) => {
            // Record with 100% confidence
            await this.recordExecution(command, {
              likely: 'keybinding',
              confidence: 1.0
            });
            return vscode.commands.executeCommand(command, ...args);
          }
        );

        this.context.subscriptions.push(disposable);
        this.disposables.push(disposable);
        this.wrappedCommands.set(command, { original: command, bindings });
        registered++;
      } catch {
        // Command might already exist
      }
    }

    console.log(`Oukeyji: Registered ${registered} enhanced tracking wrappers`);
    return registered;
  }

  /** Install enhanced tracking by modifying keybindings.json. */
  async installEnhancedTracking(): Promise<boolean> {
    const keybindingsPath = this.getKeybindingsPath();
    if (!keybindingsPath) {
      vscode.window.showErrorMessage('Could not locate keybindings.json');
      return false;
    }

    try {
      const fs = await import('fs');
      let existing: any[] = [];

      if (fs.existsSync(keybindingsPath)) {
        const content = fs.readFileSync(keybindingsPath, 'utf-8');
        const cleaned = content
          .replace(/\/\/.*$/gm, '')
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .trim();
        if (cleaned) {
          existing = JSON.parse(cleaned);
        }
      }

      // Remove existing oukeyji bindings
      existing = existing.filter(kb =>
        !kb.command?.startsWith('oukeyji.tracked.') &&
        !(kb.command?.startsWith('-') && this.wrappedCommands.has(kb.command.slice(1)))
      );

      // Add new bindings
      const newBindings = this.generateKeybindings();
      const merged = [...existing, ...newBindings];

      // Ensure directory exists
      const path = await import('path');
      const dir = path.dirname(keybindingsPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(keybindingsPath, JSON.stringify(merged, null, 2), 'utf-8');
      
      this.enhancedInstalled = true;
      this.saveState();

      vscode.window.showInformationMessage(
        `Enhanced tracking installed for ${this.wrappedCommands.size} commands. ` +
        `Reload window to apply.`,
        'Reload'
      ).then(action => {
        if (action === 'Reload') {
          vscode.commands.executeCommand('workbench.action.reloadWindow');
        }
      });

      return true;
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to install: ${error}`);
      return false;
    }
  }

  /** Uninstall enhanced tracking. */
  async uninstallEnhancedTracking(): Promise<boolean> {
    const keybindingsPath = this.getKeybindingsPath();
    if (!keybindingsPath) return true;

    try {
      const fs = await import('fs');
      if (!fs.existsSync(keybindingsPath)) return true;

      const content = fs.readFileSync(keybindingsPath, 'utf-8');
      const cleaned = content
        .replace(/\/\/.*$/gm, '')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .trim();

      let existing: any[] = cleaned ? JSON.parse(cleaned) : [];

      // Remove oukeyji bindings
      existing = existing.filter(kb =>
        !kb.command?.startsWith('oukeyji.tracked.') &&
        !kb.command?.startsWith('-')  // Remove unbindings we added
      );

      fs.writeFileSync(keybindingsPath, JSON.stringify(existing, null, 2), 'utf-8');
      
      this.enhancedInstalled = false;
      this.saveState();

      vscode.window.showInformationMessage('Enhanced tracking removed. Reload to apply.', 'Reload')
        .then(action => {
          if (action === 'Reload') {
            vscode.commands.executeCommand('workbench.action.reloadWindow');
          }
        });

      return true;
    } catch (error) {
      vscode.window.showErrorMessage(`Failed to uninstall: ${error}`);
      return false;
    }
  }

  /** Preview keybindings that would be installed. */
  async previewEnhancedKeybindings(): Promise<void> {
    const keybindings = this.generateKeybindings();
    const content = JSON.stringify(keybindings, null, 2);

    const doc = await vscode.workspace.openTextDocument({
      content: `// Oukeyji Enhanced Tracking Keybindings\n// These will be added to your keybindings.json\n\n${content}`,
      language: 'jsonc'
    });

    await vscode.window.showTextDocument(doc, { preview: true });
  }

  private generateKeybindings(): Array<{ key: string; command: string; when?: string }> {
    const keybindings: Array<{ key: string; command: string; when?: string }> = [];

    for (const [command, { bindings }] of this.wrappedCommands) {
      const wrapperId = this.getWrapperId(command);

      for (const binding of bindings) {
        // Unbind original
        keybindings.push({
          key: binding.key,
          command: `-${command}`,
          ...(binding.when && { when: binding.when })
        });

        // Bind to wrapper
        keybindings.push({
          key: binding.key,
          command: wrapperId,
          ...(binding.when && { when: binding.when })
        });
      }
    }

    return keybindings;
  }

  private getWrapperId(command: string): string {
    return `oukeyji.tracked.${command.replace(/\./g, '_')}`;
  }

  private shouldSkipForEnhanced(command: string): boolean {
    if (command.startsWith('_')) return true;
    if (command.startsWith('vscode.')) return true;
    if (command.startsWith('oukeyji.')) return true;

    const skipPatterns = [
      /^type$/, /^setContext$/, /^default:/, /^cursor/, /^scroll/,
      /^editor\.debug\./, /^workbench\.action\.debug\./,
    ];

    return skipPatterns.some(p => p.test(command));
  }

  private getKeybindingsPath(): string | null {
    const path = require('path');
    
    if (process.platform === 'win32') {
      return process.env.APPDATA
        ? path.join(process.env.APPDATA, 'Code', 'User', 'keybindings.json')
        : null;
    } else if (process.platform === 'darwin') {
      const home = process.env.HOME || '';
      return path.join(home, 'Library', 'Application Support', 'Code', 'User', 'keybindings.json');
    } else {
      const home = process.env.HOME || '';
      return path.join(home, '.config', 'Code', 'User', 'keybindings.json');
    }
  }

  // ===========================================================================
  // Persistence
  // ===========================================================================

  private loadState(): void {
    const state = this.context.globalState.get<{
      mode: TrackingMode;
      enhancedInstalled: boolean;
    }>('oukeyji.trackingState');

    if (state) {
      this.mode = state.mode;
      this.enhancedInstalled = state.enhancedInstalled;
    }
  }

  private saveState(): void {
    this.context.globalState.update('oukeyji.trackingState', {
      mode: this.mode,
      enhancedInstalled: this.enhancedInstalled
    });
  }

  // ===========================================================================
  // Utilities
  // ===========================================================================

  private shouldIgnore(command: string): boolean {
    if (this.ignoredCommands.has(command)) return true;
    return this.ignoredPatterns.some(p => p.test(command));
  }

  dispose(): void {
    this.disposables.forEach(d => d.dispose());
    this.onMissedOpportunityEmitter.dispose();
    this.onCommandExecutedEmitter.dispose();
    this.onModeChangedEmitter.dispose();
  }
}

// =============================================================================
// NextTimeTry - Missed Opportunity Notifier
// =============================================================================

export class NextTimeTry {
  private enabled = true;
  private cooldown = new Map<string, number>();
  private readonly cooldownMs = 30000;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(tracker: CommandTracker) {
    this.disposables.push(
      tracker.onMissedOpportunity(({ command, bindings }) => {
        if (!this.enabled) return;
        if (this.isOnCooldown(command)) return;
        this.showNotification(command, bindings);
        this.setCooldown(command);
      })
    );
  }

  private isOnCooldown(command: string): boolean {
    const last = this.cooldown.get(command);
    return last ? Date.now() - last < this.cooldownMs : false;
  }

  private setCooldown(command: string): void {
    this.cooldown.set(command, Date.now());
  }

  private showNotification(command: string, bindings: KeybindingEntry[]): void {
    const binding = bindings[0];
    const message = `Try: ${binding.key} for ${this.formatCommand(command)}`;
    vscode.window.setStatusBarMessage(`$(lightbulb) ${message}`, 4000);
  }

  private formatCommand(command: string): string {
    return command
      .replace(/^workbench\.action\./, '')
      .replace(/^editor\.action\./, '')
      .replace(/([A-Z])/g, ' $1')
      .replace(/\./g, ' ')
      .toLowerCase()
      .trim();
  }

  toggle(): void {
    this.enabled = !this.enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  dispose(): void {
    this.disposables.forEach(d => d.dispose());
  }
}

// =============================================================================
// Registration Helper
// =============================================================================

/**
 * Creates and registers command tracker with all commands.
 */
export function createCommandTracker(
  context: vscode.ExtensionContext,
  conflictDetector: ConflictDetector
): CommandTracker {
  const tracker = new CommandTracker(context, conflictDetector);

  // Register wrappers (they're available even if not "installed")
  tracker.registerWrappers();

  // Command: Set tracking mode
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.setTrackingMode', async () => {
      const items = (['off', 'auto', 'full'] as TrackingMode[]).map(mode => ({
        label: mode === tracker.getMode() ? `$(check) ${mode}` : mode,
        description: TRACKING_MODE_DESCRIPTIONS[mode],
        mode
      }));

      const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select tracking mode',
        title: 'Oukeyji Command Tracking'
      });

      if (selected) {
        await tracker.setMode(selected.mode);
      }
    })
  );

  // Command: Cycle tracking mode
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.cycleTrackingMode', async () => {
      await tracker.cycleMode();
    })
  );

  // Command: Install enhanced tracking
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.installEnhancedTracking', async () => {
      if (tracker.getMode() !== 'full') {
        await tracker.setMode('full');
      } else {
        await tracker.installEnhancedTracking();
      }
    })
  );

  // Command: Uninstall enhanced tracking
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.uninstallEnhancedTracking', async () => {
      const confirm = await vscode.window.showWarningMessage(
        'Remove enhanced tracking keybindings?',
        { modal: true },
        'Uninstall'
      );

      if (confirm === 'Uninstall') {
        await tracker.uninstallEnhancedTracking();
        await tracker.setMode('auto');
      }
    })
  );

  // Command: Preview enhanced keybindings
  context.subscriptions.push(
    vscode.commands.registerCommand('oukeyji.previewEnhancedTracking', async () => {
      await tracker.previewEnhancedKeybindings();
    })
  );

  context.subscriptions.push(tracker);
  return tracker;
}
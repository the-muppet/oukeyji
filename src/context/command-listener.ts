/**
 * Command execution tracking for Oukeyji Board.
 * Listens to command executions to provide learning feedback.
 */
import * as vscode from 'vscode';
import { KeybindingEntry, ConflictDetector } from './conflict-detector';

/** Record of a command execution. */
export interface CommandExecution {
  command: string;
  timestamp: number;
  hadKeybinding: boolean;
  usedKeybinding: boolean;
  possibleBindings: KeybindingEntry[];
}

/** Execution source detection result. */
export interface ExecutionSource {
  likely: 'keybinding' | 'palette' | 'menu' | 'mouse' | 'unknown';
  confidence: number;
}

/**
 * Listens to command executions and tracks learning opportunities.
 * Detects when commands with keybindings are executed via palette/menu.
 */
export class CommandListener {
  private readonly conflictDetector: ConflictDetector;
  private readonly disposables: vscode.Disposable[] = [];
  private readonly executionLog: CommandExecution[] = [];
  private readonly maxLogSize = 500;
  
  // Track recent keypresses to detect keybinding usage
  private lastKeyTime = 0;
  private readonly keyTimeWindow = 100; // ms

  // Commands to ignore (too noisy or not user-initiated)
  private readonly ignoredCommands = new Set([
    'type',
    'setContext',
    'default:type',
    'editor.action.inlineSuggest.commit',
    'vscode.executeDocumentSymbolProvider',
    'vscode.executeHoverProvider',
    'vscode.executeDefinitionProvider',
    'vscode.executeReferenceProvider',
    'cursorMove',
    'scroll',
  ]);

  // Patterns to ignore
  private readonly ignoredPatterns = [
    /^_/,                    // Internal commands
    /^vscode\./,             // VS Code internal
    /^editor\.debug\./,      // Debug internals
    /^workbench\.action\.debug\./, // More debug
  ];

  private onMissedOpportunityEmitter = new vscode.EventEmitter<{
    command: string;
    bindings: KeybindingEntry[];
  }>();

  /** Fires when user executes a command via palette/menu that has a keybinding. */
  readonly onMissedOpportunity = this.onMissedOpportunityEmitter.event;

  private onCommandExecutedEmitter = new vscode.EventEmitter<CommandExecution>();
  
  /** Fires on any tracked command execution. */
  readonly onCommandExecuted = this.onCommandExecutedEmitter.event;

  constructor(conflictDetector: ConflictDetector) {
    this.conflictDetector = conflictDetector;
    this.startListening();
  }

  private startListening(): void {
    // Track keyboard activity to detect keybinding usage
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument(() => {
        this.lastKeyTime = Date.now();
      })
    );

    // Unfortunately, VS Code doesn't have a direct onDidExecuteCommand API
    // We need to use extension API polling or wrap specific commands
    // For now, we'll hook into the command execution via a different approach
    
    // Method 1: Override specific high-value commands
    this.wrapHighValueCommands();
  }

  /**
   * Wraps frequently-used commands to track their execution.
   * Call this during extension activation.
   */
  private wrapHighValueCommands(): void {
    // List of commands worth tracking for learning
    const trackableCommands = [
      'workbench.action.showCommands',
      'workbench.action.quickOpen',
      'workbench.action.gotoSymbol',
      'editor.action.goToReferences',
      'editor.action.revealDefinition',
      'editor.action.rename',
      'editor.action.formatDocument',
      'editor.action.formatSelection',
      'editor.action.quickFix',
      'workbench.action.findInFiles',
      'editor.action.startFindReplaceAction',
      'workbench.action.terminal.toggleTerminal',
      'workbench.action.toggleSidebarVisibility',
      'workbench.action.togglePanel',
      'editor.action.commentLine',
      'editor.action.blockComment',
    ];

    // Note: Direct command interception isn't possible in VS Code extension API
    // Alternative approaches:
    // 1. Register wrapper commands and suggest users rebind
    // 2. Use telemetry events if available
    // 3. Monitor for specific state changes that indicate command usage
    
    // For now, we expose a manual tracking method that can be called
    // from the extension's command palette handler
  }

  /**
   * Manually records a command execution.
   * Call this when you intercept command execution.
   */
  async recordExecution(
    command: string,
    source: ExecutionSource
  ): Promise<CommandExecution | null> {
    if (this.shouldIgnore(command)) return null;

    const bindings = await this.conflictDetector.getBindingsForCommand(command);
    const hadKeybinding = bindings.length > 0;
    const usedKeybinding = source.likely === 'keybinding';

    const execution: CommandExecution = {
      command,
      timestamp: Date.now(),
      hadKeybinding,
      usedKeybinding,
      possibleBindings: bindings
    };

    this.executionLog.push(execution);
    if (this.executionLog.length > this.maxLogSize) {
      this.executionLog.shift();
    }

    this.onCommandExecutedEmitter.fire(execution);

    // Detect missed opportunity
    if (hadKeybinding && !usedKeybinding) {
      this.onMissedOpportunityEmitter.fire({
        command,
        bindings
      });
    }

    return execution;
  }

  /**
   * Detects how a command was likely executed.
   * Uses timing heuristics since VS Code doesn't expose this directly.
   */
  detectExecutionSource(): ExecutionSource {
    const now = Date.now();
    const timeSinceKey = now - this.lastKeyTime;

    // If a key was pressed very recently, likely keybinding
    if (timeSinceKey < this.keyTimeWindow) {
      return { likely: 'keybinding', confidence: 0.8 };
    }

    // Otherwise, likely palette or menu
    return { likely: 'palette', confidence: 0.5 };
  }

  /**
   * Returns recent executions where a keybinding could have been used.
   */
  getMissedOpportunities(since?: number): CommandExecution[] {
    const cutoff = since ?? Date.now() - 3600000; // Last hour by default
    return this.executionLog.filter(e => 
      e.timestamp >= cutoff && 
      e.hadKeybinding && 
      !e.usedKeybinding
    );
  }

  /**
   * Returns execution statistics for analytics.
   */
  getStats(): {
    total: number;
    withKeybinding: number;
    usedKeybinding: number;
    missedOpportunities: number;
    topMissed: Array<{ command: string; count: number }>;
  } {
    const total = this.executionLog.length;
    const withKeybinding = this.executionLog.filter(e => e.hadKeybinding).length;
    const usedKeybinding = this.executionLog.filter(e => e.usedKeybinding).length;
    const missedOpportunities = this.executionLog.filter(
      e => e.hadKeybinding && !e.usedKeybinding
    ).length;

    // Count missed by command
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
      topMissed
    };
  }

  private shouldIgnore(command: string): boolean {
    if (this.ignoredCommands.has(command)) return true;
    return this.ignoredPatterns.some(p => p.test(command));
  }

  dispose(): void {
    this.disposables.forEach(d => d.dispose());
    this.onMissedOpportunityEmitter.dispose();
    this.onCommandExecutedEmitter.dispose();
  }
}

/**
 * Shows a transient notification when a keybinding could have been used.
 */
export class NextTimeTry {
  private enabled = true;
  private cooldown = new Map<string, number>();
  private readonly cooldownMs = 30000; // Don't nag about same command within 30s

  constructor(listener: CommandListener) {

    listener.onMissedOpportunity(({ command, bindings }) => {
      if (!this.enabled) return;
      if (this.isOnCooldown(command)) return;

      this.showNotification(command, bindings);
      this.setCooldown(command);
    });
  }

  private isOnCooldown(command: string): boolean {
    const last = this.cooldown.get(command);
    if (!last) return false;
    return Date.now() - last < this.cooldownMs;
  }

  private setCooldown(command: string): void {
    this.cooldown.set(command, Date.now());
  }

  private showNotification(command: string, bindings: KeybindingEntry[]): void {
    const binding = bindings[0]; // Show first available
    const message = `Try: ${binding.key} for ${this.formatCommand(command)}`;
    
    // Use setStatusBarMessage for non-intrusive notification
    vscode.window.setStatusBarMessage(`$(lightbulb) ${message}`, 4000);
  }

  private formatCommand(command: string): string {
    // Convert command ID to readable name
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
}
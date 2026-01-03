/**
 * Keybinding conflict detection for Oukeyji Board.
 * Builds a complete map of all keybindings and identifies conflicts.
 */
import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';

/** Source of a keybinding. */
export type BindingSource = 'default' | 'user' | 'extension';

/** A single keybinding entry with source information. */
export interface KeybindingEntry {
  key: string;
  command: string;
  when?: string;
  source: BindingSource;
  sourceId?: string;      // Extension ID if source is 'extension'
  sourceName?: string;    // Display name of source
  isNegation: boolean;    // True if command starts with '-' (removal)
}


/** Represents a conflict for a specific key combination. */
export interface KeyConflict {
  key: string;
  bindings: KeybindingEntry[];
  effectiveBinding?: KeybindingEntry | null;
  hasConflict: boolean;
  conflictType?: 'override' | 'ambiguous' | 'contextual';
}

/** Full keybinding map with conflict analysis. */
export interface KeybindingMap {
  bindings: Map<string, KeybindingEntry[]>;
  conflicts: Map<string, KeyConflict>;
  byCommand: Map<string, KeybindingEntry[]>;
}

/**
 * Gets the path to the VS Code installation directory.
 * Used to locate default keybindings file.
*/
function getVSCodeInstallPath(): string {
  // Get the path to the VS Code installation directory
  const execDir = path.dirname(process.execPath);
  // Windows path
  const winPath = path.join(execDir, 'resources', 'app', 'out', 'vs', 'workbench', 'services', 'keybinding', 'browser');

  if (fs.existsSync(winPath)) {
    return winPath;
  }
  
  // macOS: Code.exe is inside .app bundle
  const macPath = path.join(execDir, '..', 'Resources', 'app', 'out', 'vs', 'workbench', 'services', 'keybinding', 'browser');
  if (fs.existsSync(macPath)) {
    return macPath;
  }

  // Linux: similar structure
  const linuxPath = path.join(execDir, 'resources', 'app', 'out', 'vs', 'workbench', 'services', 'keybinding', 'browser');
  if (fs.existsSync(linuxPath)) {
    return linuxPath;
  }
  
  return '';
}

/**
 * Detects and analyzes keybinding conflicts across all sources.
 * Caches results and refreshes on configuration changes.
*/
export class ConflictDetector {
  private cache: KeybindingMap | null = null;
  private readonly disposables: vscode.Disposable[] = [];

  constructor() {
    // Invalidate cache on relevant changes
    this.disposables.push(
      vscode.extensions.onDidChange(() => this.invalidate()),
      vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration('keyboard')) {
          this.invalidate();
        }
      })
    );
  }

  /** Clears the cached keybinding map. */
  invalidate(): void {
    this.cache = null;
  }

  /**
   * Builds or returns cached keybinding map with conflict analysis.
  */
  async getKeybindingMap(): Promise<KeybindingMap> {
    if (this.cache) return this.cache;

    const bindings = new Map<string, KeybindingEntry[]>();
    const byCommand = new Map<string, KeybindingEntry[]>();

    // Collect from all sources
    const allBindings = [
      ...await this.getDefaultBindings(),
      ...await this.getUserBindings(),
      ...await this.getExtensionBindings()
    ];

    // Index by key and command
    for (const binding of allBindings) {
      const normalizedKey = this.normalizeKey(binding.key);
      
      if (!bindings.has(normalizedKey)) {
        bindings.set(normalizedKey, []);
      }
      bindings.get(normalizedKey)!.push(binding);

      if (!binding.isNegation) {
        if (!byCommand.has(binding.command)) {
          byCommand.set(binding.command, []);
        }
        byCommand.get(binding.command)!.push(binding);
      }
    }

    // Analyze conflicts
    const conflicts = this.analyzeConflicts(bindings);

    this.cache = { bindings, conflicts, byCommand };
    return this.cache;
  }

  /**
   * Gets conflict information for a specific key combination.
   * Returns null if key has no bindings.
  */
  async getConflict(key: string): Promise<KeyConflict | null> {
    const map = await this.getKeybindingMap();
    const normalizedKey = this.normalizeKey(key);
    return map.conflicts.get(normalizedKey) ?? null;
  }

  /**
   * Gets all bindings for a command.
   * Useful for showing "this command is also bound to X, Y, Z".
  */
  async getBindingsForCommand(command: string): Promise<KeybindingEntry[]> {
    const map = await this.getKeybindingMap();
    return map.byCommand.get(command) ?? [];
  }

  /**
   * Gets the effective binding for a key in a given context.
   * Evaluates 'when' clauses against current editor state.
  */
  async getEffectiveBinding(
    key: string,
    context?: { languageId?: string; hasSelection?: boolean; inDiffEditor?: boolean }
  ): Promise<KeybindingEntry | null> {
    const conflict = await this.getConflict(key);
    if (!conflict) return null;

    // Filter to non-negation bindings
    const active = conflict.bindings.filter(b => !b.isNegation);
    if (active.length === 0) return null;
    if (active.length === 1) return active[0];

    // Evaluate when clauses (simplified - VS Code's actual evaluation is more complex)
    const matching = active.filter(b => this.evaluateWhen(b.when, context));
    
    // Return most specific (user > extension > default, and more specific when clause wins)
    return this.pickMostSpecific(matching);
  }

  /**
   * Returns a summary of all detected conflicts for display.
  */
  async getAllConflicts(): Promise<KeyConflict[]> {
    const map = await this.getKeybindingMap();
    return Array.from(map.conflicts.values()).filter(c => c.hasConflict);
  }

  async getDefaultBindings(): Promise<KeybindingEntry[]>{
    const vscodePath = getVSCodeInstallPath();
    if (!vscodePath) return [];

    // The defaults are in this compiled file
    const registryPath = path.join(
      vscodePath,
      'resources/app/out/vs/workbench/services/keybinding/browser/keyboardLayouts/layout.contribution.js'
    );

    if (!fs.existsSync(registryPath)) return [];

    const content = fs.readFileSync(registryPath, 'utf-8');

    // Extract keybinding definitions via regex
    const bindings: KeybindingEntry[] = [];

    // fragile but workable
    const pattern = /\{\s*key:\s*['"]([^'"]+)['"]\s*,\s*command:\s*['"]([^'"]+)['"]/g;
    let match;

    while ((match = pattern.exec(content)) !== null) {
      bindings.push({
        key: match[1],
        command: match[2],
        source: 'default',
        isNegation: false
      });
    }

    return bindings;
  }

  /**
   * Gets all user-defined keybindings.
  */
  private async getUserBindings(): Promise<KeybindingEntry[]> {
    const results: KeybindingEntry[] = [];

    // Find keybindings.json
    const configPaths = this.getKeybindingsJsonPaths();
    
    for (const configPath of configPaths) {
      try {
        if (fs.existsSync(configPath)) {
          const content = fs.readFileSync(configPath, 'utf-8');
          const parsed = this.parseJsonc(content);
          
          for (const kb of parsed) {
            if (kb.key && kb.command) {
              results.push({
                key: kb.key,
                command: kb.command.replace(/^-/, ''),
                when: kb.when,
                source: 'user',
                sourceName: 'User Settings',
                isNegation: kb.command.startsWith('-')
              });
            }
          }
        }
      } catch (error) {
        console.error(`Failed to parse ${configPath}:`, error);
      }
    }

    return results;
  }

  /**
   * Gets all extension-defined keybindings.
  */
  private async getExtensionBindings(): Promise<KeybindingEntry[]|[]> {
    const results: KeybindingEntry[] = [];

    for (const ext of vscode.extensions.all) {
      if (ext.packageJSON.isBuiltin) continue;

      const pkg = ext.packageJSON;
      const keybindings = pkg.contributes?.keybindings;
      if (!keybindings || !Array.isArray(keybindings)) continue;

      for (const kb of keybindings) {
        if (kb.key && kb.command) {
          results.push({
            key: kb.key,
            command: kb.command.replace(/^-/, ''),
            when: kb.when,
            source: 'extension',
            sourceId: ext.id,
            sourceName: pkg.displayName || pkg.name,
            isNegation: kb.command.startsWith('-')
          });
        }
      }
    }
    return results;
  }

  /**
   * Gets possible paths to user keybindings.json based on platform.
  */
  private getKeybindingsJsonPaths(): string[] {
    const paths: string[] = [];
    
    // Platform-specific paths
    if (process.platform === 'win32') {
      if (process.env.APPDATA) {
        paths.push(path.join(process.env.APPDATA, 'Code', 'User', 'keybindings.json'));
        paths.push(path.join(process.env.APPDATA, 'Code - Insiders', 'User', 'keybindings.json'));
      }
    } else if (process.platform === 'darwin') {
      const home = process.env.HOME || '';
      paths.push(path.join(home, 'Library', 'Application Support', 'Code', 'User', 'keybindings.json'));
      paths.push(path.join(home, 'Library', 'Application Support', 'Code - Insiders', 'User', 'keybindings.json'));
    } else {
      const home = process.env.HOME || '';
      paths.push(path.join(home, '.config', 'Code', 'User', 'keybindings.json'));
      paths.push(path.join(home, '.config', 'Code - Insiders', 'User', 'keybindings.json'));
    }

    return paths;
  }

  /** 
   * Parses JSONC content, ignoring comments.
  */
  private parseJsonc(content: string): any[] {
    // Remove comments (// and /* */)
    const cleaned = content
      .replace(/\/\/.*$/gm, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .trim();
    
    try {
      return JSON.parse(cleaned);
    } catch {
      return [];
    }
  }

  /** 
   * Normalizes a key combination string for consistent comparison.
  */
  private normalizeKey(key: string): string {
    return key
      .toLowerCase()
      .split('+')
      .map(part => part.trim())
      .sort((a, b) => {
        const order = ['ctrl', 'alt', 'shift', 'meta', 'cmd'];
        const aIdx = order.indexOf(a);
        const bIdx = order.indexOf(b);
        if (aIdx >= 0 && bIdx >= 0) return aIdx - bIdx;
        if (aIdx >= 0) return -1;
        if (bIdx >= 0) return 1;
        return 0;
      })
      .join('+');
  }

  /** 
   * Analyzes conflicts in the keybinding map.
  */
  private analyzeConflicts(bindings: Map<string, KeybindingEntry[]>): Map<string, KeyConflict> {
    const conflicts = new Map<string, KeyConflict>();

    for (const [key, entries] of bindings) {
      // Filter out negations for conflict analysis
      const active = entries.filter(e => !e.isNegation);
      
      const conflict: KeyConflict = {
        key,
        bindings: entries,
        hasConflict: false
      };

      if (active.length > 1) {
        // Check if it's a real conflict or just contextual bindings
        const whenClauses = active.map(e => e.when || '').filter(Boolean);
        const uniqueWhens = new Set(whenClauses);

        if (uniqueWhens.size === active.length && whenClauses.length === active.length) {
          // All have different when clauses - contextual, not conflicting
          conflict.conflictType = 'contextual';
        } else if (active.some(e => !e.when) && active.some(e => e.when)) {
          // Mix of global and contextual - override situation
          conflict.hasConflict = true;
          conflict.conflictType = 'override';
        } else {
          // Ambiguous - multiple bindings could apply
          conflict.hasConflict = true;
          conflict.conflictType = 'ambiguous';
        }

        // Determine effective binding (simplified)
        conflict.effectiveBinding = this.pickMostSpecific(active);
      } else if (active.length === 1) {
        conflict.effectiveBinding = active[0];
      }

      conflicts.set(key, conflict);
    }

    return conflicts;
  }

  /**
   * Picks the most specific binding from a list, based on source and when clause.
  */
  private pickMostSpecific(bindings: KeybindingEntry[]): KeybindingEntry | null {
    if (bindings.length === 0) return null;

    // Priority: user > extension > default
    // Within same source: more specific when clause wins
    const sorted = [...bindings].sort((a, b) => {
      const sourceOrder: Record<BindingSource, number> = { user: 0, extension: 1, default: 2 };
      const sourceDiff = sourceOrder[a.source] - sourceOrder[b.source];
      if (sourceDiff !== 0) return sourceDiff;

      // More specific when clause (longer, more conditions) wins
      const aSpecificity = (a.when || '').length;
      const bSpecificity = (b.when || '').length;
      return bSpecificity - aSpecificity;
    });

    return sorted[0];
  }

  /** 
   * Evaluates a when clause against provided context.
  */
  private evaluateWhen(when: string | undefined, context?: {
    languageId?: string;
    hasSelection?: boolean;
    inDiffEditor?: boolean;
  }): boolean {
    if (!when) return true; // No condition = always applies
    if (!context) return true; // No context to evaluate against

    // Simplified when clause evaluation
    // Real VS Code evaluation is much more complex
    const clause = when.toLowerCase();

    if (clause.includes('editorlangid') && context.languageId) {
      const match = clause.match(/editorlangid\s*==\s*'?(\w+)'?/);
      if (match && match[1] !== context.languageId) return false;
    }

    if (clause.includes('editorhasselection') && context.hasSelection !== undefined) {
      if (clause.includes('!editorhasselection') && context.hasSelection) return false;
      if (!clause.includes('!') && clause.includes('editorhasselection') && !context.hasSelection) return false;
    }

    if (clause.includes('isindiffeditor') && context.inDiffEditor !== undefined) {
      if (clause.includes('!isindiffeditor') && context.inDiffEditor) return false;
      if (!clause.includes('!') && clause.includes('isindiffeditor') && !context.inDiffEditor) return false;
    }

    return true;
  }

  /** Disposes event listeners. */
  dispose(): void {
    this.disposables.forEach(d => d.dispose());
  }
}

/**
 * Formats a conflict for display in UI.
 */
export function formatConflict(conflict: KeyConflict): string {
  if (!conflict.hasConflict) {
    const binding = conflict.effectiveBinding;
    if (binding) {
      return `${binding.command} (${binding.sourceName || binding.source})`;
    }
    return 'No binding';
  }

  const parts = conflict.bindings
    .filter(b => !b.isNegation)
    .map(b => {
      const source = b.sourceName || b.source;
      const when = b.when ? ` [${truncateWhen(b.when)}]` : '';
      return `${b.command} (${source}${when})`;
    });

  return parts.join(' | ');
}

/**
 * Truncates a when clause for display.
 */
function truncateWhen(when: string, maxLen: number = 20): string {
  if (when.length <= maxLen) return when;
  return when.slice(0, maxLen - 2) + '..';
}
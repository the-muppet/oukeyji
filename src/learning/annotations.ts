/**
 * Personal annotations for Oukeyji Board.
 * Allows users to mark shortcuts they want to learn with custom notes.
 */
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

/** A user annotation for a shortcut or command. */
export interface ShortcutAnnotation {
  id: string;                    // Unique ID (command or custom)
  command?: string;              // VS Code command ID
  keys?: string;                 // Keybinding (user can override)
  description?: string;          // User's own description
  note?: string;                 // Personal learning note
  priority: 'high' | 'medium' | 'low';
  tags?: string[];               // Custom tags for filtering
  created: number;
  lastReviewed?: number;
}

/** Annotations file structure. */
interface AnnotationsFile {
  version: 1;
  annotations: ShortcutAnnotation[];
}

/**
 * Manages personal shortcut annotations stored in workspace or global config.
 */
export class AnnotationManager {
  private annotations: Map<string, ShortcutAnnotation> = new Map();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly onDidChangeEmitter = new vscode.EventEmitter<void>();
  
  /** Fires when annotations are modified. */
  readonly onDidChange = this.onDidChangeEmitter.event;

  constructor() {
    this.load();
    
    // Watch for file changes
    this.setupFileWatcher();
  }

  private getFilePath(): string | null {
    // Prefer workspace-local file, fall back to global
    const workspaceFolders = vscode.workspace.workspaceFolders;
    
    if (workspaceFolders && workspaceFolders.length > 0) {
      return path.join(workspaceFolders[0].uri.fsPath, '.vscode', 'oukeyji-annotations.json');
    }

    // Global fallback
    const globalPath = this.getGlobalPath();
    return globalPath;
  }

  private getGlobalPath(): string {
    const home = process.env.HOME || process.env.USERPROFILE || '';
    return path.join(home, '.oukeyji-annotations.json');
  }

  private setupFileWatcher(): void {
    const filePath = this.getFilePath();
    if (!filePath) return;

    // Use glob pattern that works for both workspace and global paths
    const fileUri = vscode.Uri.file(filePath);
    const watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(fileUri, '')
    );

    // Fallback: also watch using absolute glob pattern
    const globWatcher = vscode.workspace.createFileSystemWatcher(filePath);

    this.disposables.push(
      watcher,
      globWatcher,
      watcher.onDidChange(() => this.load()),
      watcher.onDidCreate(() => this.load()),
      watcher.onDidDelete(() => {
        this.annotations.clear();
        this.onDidChangeEmitter.fire();
      }),
      globWatcher.onDidChange(() => this.load()),
      globWatcher.onDidCreate(() => this.load()),
      globWatcher.onDidDelete(() => {
        this.annotations.clear();
        this.onDidChangeEmitter.fire();
      })
    );
  }

  private load(): void {
    const filePath = this.getFilePath();
    if (!filePath) return;

    try {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        const data: AnnotationsFile = JSON.parse(content);
        
        this.annotations.clear();
        for (const ann of data.annotations) {
          this.annotations.set(ann.id, ann);
        }
        
        this.onDidChangeEmitter.fire();
      }
    } catch (error) {
      console.error('Failed to load annotations:', error);
    }
  }

  private save(): void {
    const filePath = this.getFilePath();
    if (!filePath) return;

    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const data: AnnotationsFile = {
        version: 1,
        annotations: Array.from(this.annotations.values())
      };

      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
      this.onDidChangeEmitter.fire();
    } catch (error) {
      console.error('Failed to save annotations:', error);
      vscode.window.showErrorMessage(`Failed to save annotations: ${error}`);
    }
  }

  /** Adds or updates an annotation. */
  set(annotation: ShortcutAnnotation): void {
    this.annotations.set(annotation.id, annotation);
    this.save();
  }

  /** Gets an annotation by ID. */
  get(id: string): ShortcutAnnotation | undefined {
    return this.annotations.get(id);
  }

  /** Removes an annotation. */
  delete(id: string): boolean {
    const result = this.annotations.delete(id);
    if (result) this.save();
    return result;
  }

  /** Returns all annotations. */
  getAll(): ShortcutAnnotation[] {
    return Array.from(this.annotations.values());
  }

  /** Returns annotations sorted by priority and recency. */
  getPrioritized(): ShortcutAnnotation[] {
    const priorityOrder = { high: 0, medium: 1, low: 2 };
    
    return this.getAll().sort((a, b) => {
      // Sort by priority first
      const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
      if (pDiff !== 0) return pDiff;
      
      // Then by least recently reviewed
      const aReview = a.lastReviewed || 0;
      const bReview = b.lastReviewed || 0;
      return aReview - bReview;
    });
  }

  /** Returns annotations matching a tag. */
  getByTag(tag: string): ShortcutAnnotation[] {
    return this.getAll().filter(a => a.tags?.includes(tag));
  }

  /** Marks an annotation as reviewed (updates lastReviewed). */
  markReviewed(id: string): void {
    const ann = this.annotations.get(id);
    if (ann) {
      ann.lastReviewed = Date.now();
      this.save();
    }
  }

  /** Creates a quick annotation from command palette. */
  async quickAdd(): Promise<void> {
    // Step 1: Get command ID
    const commandId = await vscode.window.showInputBox({
      prompt: 'Enter command ID or keybinding to annotate',
      placeHolder: 'e.g., editor.action.revealDefinition or Ctrl+Shift+P'
    });

    if (!commandId) return;

    // Step 2: Get user's note
    const note = await vscode.window.showInputBox({
      prompt: 'Add a learning note (optional)',
      placeHolder: 'e.g., "Use this instead of clicking on symbols"'
    });

    // Step 3: Get priority
    const priority = await vscode.window.showQuickPick(
      ['high', 'medium', 'low'],
      { placeHolder: 'Select learning priority' }
    ) as 'high' | 'medium' | 'low' | undefined;

    if (!priority) return;

    const annotation: ShortcutAnnotation = {
      id: `user-${Date.now()}`,
      command: commandId.includes('+') ? undefined : commandId,
      keys: commandId.includes('+') ? commandId : undefined,
      note: note || undefined,
      priority,
      created: Date.now()
    };

    this.set(annotation);
    vscode.window.showInformationMessage(`Added annotation for ${commandId}`);
  }

  /** Opens the annotations file for manual editing. */
  async openFile(): Promise<void> {
    const filePath = this.getFilePath();
    if (!filePath) {
      vscode.window.showWarningMessage('No workspace or home folder available for annotations');
      return;
    }

    // Create file with template if it doesn't exist
    if (!fs.existsSync(filePath)) {
      const template: AnnotationsFile = {
        version: 1,
        annotations: [
          {
            id: 'example-1',
            command: 'editor.action.revealDefinition',
            keys: 'F12',
            description: 'Go to Definition',
            note: 'Use this instead of Ctrl+Click',
            priority: 'high',
            tags: ['navigation', 'learn-this-week'],
            created: Date.now()
          }
        ]
      };

      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, JSON.stringify(template, null, 2), 'utf-8');
    }

    const doc = await vscode.workspace.openTextDocument(filePath);
    await vscode.window.showTextDocument(doc);
  }

  /** Returns all unique tags across annotations. */
  getAllTags(): string[] {
    const tags = new Set<string>();
    for (const ann of this.annotations.values()) {
      if (ann.tags) {
        ann.tags.forEach(t => tags.add(t));
      }
    }
    return Array.from(tags).sort();
  }

  dispose(): void {
    this.disposables.forEach(d => d.dispose());
    this.onDidChangeEmitter.dispose();
  }
}

/**
 * Integrates annotations with the suggestion system.
 * Boosts annotated shortcuts in the suggestion ranking.
 */
export function getAnnotationBoost(
  command: string,
  annotations: AnnotationManager
): number {
  const all = annotations.getAll();
  
  for (const ann of all) {
    if (ann.command === command) {
      switch (ann.priority) {
        case 'high': return 50;
        case 'medium': return 30;
        case 'low': return 10;
      }
    }
  }
  
  return 0;
}
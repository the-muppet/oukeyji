/**
 * Usage analytics dashboard for Oukeyji Board.
 * Provides a webview showing learning progress and statistics.
 */
import * as vscode from 'vscode';
import { CommandTracker, TrackingStats } from '../learning/commands';
import { AnnotationManager } from '../learning/annotations';
import { ConflictDetector } from '../context/conflict-detector';

/**
 * Interface for learning trackers compatible with the dashboard.
 */
interface LearningTrackerLike {
  getStats(): {
    total: number;
    mastered: number;
    recentlyUsed: Array<{
      id: string;
      level: string;
      count: number;
      streak: number;
      lastUsed: number;
    }>;
    byLevel?: Record<string, number>;
  };
  shouldShow(id: string): boolean;
  reset(): void;
  demote?(id: string): void;
}

/**
 * Manages the analytics dashboard webview panel.
 */
export class AnalyticsDashboard {
  private static instance: AnalyticsDashboard | undefined;
  private panel: vscode.WebviewPanel | undefined;

  private readonly tracker: LearningTrackerLike;
  private readonly commandTracker: CommandTracker;
  private readonly annotations: AnnotationManager;
  private readonly conflicts: ConflictDetector;

  private constructor(
    tracker: LearningTrackerLike,
    commandTracker: CommandTracker,
    annotations: AnnotationManager,
    conflicts: ConflictDetector
  ) {
    this.tracker = tracker;
    this.commandTracker = commandTracker;
    this.annotations = annotations;
    this.conflicts = conflicts;
  }

  static create(
    tracker: LearningTrackerLike,
    commandTracker: CommandTracker,
    annotations: AnnotationManager,
    conflicts: ConflictDetector
  ): AnalyticsDashboard {
    if (!AnalyticsDashboard.instance) {
      AnalyticsDashboard.instance = new AnalyticsDashboard(
        tracker, commandTracker, annotations, conflicts
      );
    }
    return AnalyticsDashboard.instance;
  }

  async show(): Promise<void> {
    if (this.panel) {
      this.panel.reveal();
      await this.refresh();
      return;
    }

    this.panel = vscode.window.createWebviewPanel(
      'oukeyjiDashboard',
      'Oukeyji Learning Dashboard',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true
      }
    );

    this.panel.onDidDispose(() => {
      this.panel = undefined;
    });

    this.panel.webview.onDidReceiveMessage(async message => {
      switch (message.command) {
        case 'refresh':
          await this.refresh();
          break;
        case 'resetProgress':
          this.tracker.reset();
          await this.refresh();
          break;
        case 'demote':
          this.tracker.demote?.(message.shortcutId);
          await this.refresh();
          break;
        case 'openAnnotations':
          this.annotations.openFile();
          break;
      }
    });

    await this.refresh();
  }

  private async refresh(): Promise<void> {
    if (!this.panel) return;

    const stats = this.tracker.getStats();
    const commandStats = this.commandTracker.getStats();
    const allAnnotations = this.annotations.getAll();
    const allConflicts = await this.conflicts.getAllConflicts();

    this.panel.webview.html = this.getHtml(stats, commandStats, allAnnotations, allConflicts);
  }

  private getHtml(
    stats: ReturnType<LearningTrackerLike['getStats']>,
    commandStats: TrackingStats,
    annotations: ReturnType<AnnotationManager['getAll']>,
    conflicts: Awaited<ReturnType<ConflictDetector['getAllConflicts']>>
  ): string {
    const levelColors = {
      new: '#888',
      learning: '#f59e0b',
      familiar: '#3b82f6',
      known: '#10b981',
      mastered: '#8b5cf6'
    };

    const recentHtml = stats.recentlyUsed.map(r => `
      <tr>
        <td><code>${r.id}</code></td>
        <td><span class="level" style="background:${levelColors[r.level as keyof typeof levelColors] ?? '#888'}">${r.level}</span></td>
        <td>${r.count}</td>
        <td>${r.streak}d</td>
        <td>${this.formatRelativeTime(r.lastUsed)}</td>
      </tr>
    `).join('');

    const missedHtml = commandStats.topMissed.slice(0, 5).map(m => `
      <tr>
        <td><code>${m.command}</code></td>
        <td>${m.count}</td>
      </tr>
    `).join('');

    const annotationsHtml = annotations.slice(0, 5).map(a => `
      <tr>
        <td>${a.keys || a.command}</td>
        <td><span class="priority priority-${a.priority}">${a.priority}</span></td>
        <td>${a.note || '-'}</td>
      </tr>
    `).join('');

    const conflictsHtml = conflicts.slice(0, 5).map(c => `
      <tr>
        <td><code>${c.key}</code></td>
        <td>${c.bindings.length}</td>
        <td><span class="conflict-type">${c.conflictType}</span></td>
      </tr>
    `).join('');

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    body {
      font-family: var(--vscode-font-family);
      padding: 20px;
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
    }
    h1 { margin-bottom: 10px; }
    h2 { 
      margin-top: 30px;
      margin-bottom: 15px;
      border-bottom: 1px solid var(--vscode-widget-border);
      padding-bottom: 5px;
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 15px;
      margin: 20px 0;
    }
    .stat-card {
      background: var(--vscode-editor-inactiveSelectionBackground);
      padding: 15px;
      border-radius: 8px;
      text-align: center;
    }
    .stat-value {
      font-size: 2em;
      font-weight: bold;
      color: var(--vscode-textLink-foreground);
    }
    .stat-label {
      font-size: 0.9em;
      opacity: 0.8;
      margin-top: 5px;
    }
    .level-bar {
      display: flex;
      height: 24px;
      border-radius: 4px;
      overflow: hidden;
      margin: 10px 0;
    }
    .level-segment {
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.8em;
      color: white;
      min-width: 40px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
    }
    th, td {
      text-align: left;
      padding: 8px 12px;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    th {
      background: var(--vscode-editor-inactiveSelectionBackground);
    }
    code {
      background: var(--vscode-textCodeBlock-background);
      padding: 2px 6px;
      border-radius: 3px;
      font-size: 0.9em;
    }
    .level {
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 0.8em;
      color: white;
    }
    .priority {
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 0.8em;
    }
    .priority-high { background: #ef4444; color: white; }
    .priority-medium { background: #f59e0b; color: white; }
    .priority-low { background: #6b7280; color: white; }
    .conflict-type {
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 0.8em;
      background: #ef4444;
      color: white;
    }
    .actions {
      margin: 20px 0;
    }
    button {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 8px 16px;
      border-radius: 4px;
      cursor: pointer;
      margin-right: 10px;
    }
    button:hover {
      background: var(--vscode-button-hoverBackground);
    }
    .danger {
      background: #ef4444;
    }
    .empty {
      opacity: 0.6;
      font-style: italic;
      padding: 10px;
    }
    .hint {
      opacity: 0.7;
      font-size: 0.9em;
      margin-bottom: 10px;
    }
  </style>
</head>
<body>
  <h1>Oukeyji Learning Dashboard</h1>
  
  <div class="stats-grid">
    <div class="stat-card">
      <div class="stat-value">${stats.total}</div>
      <div class="stat-label">Shortcuts Tracked</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${stats.mastered ?? stats.byLevel?.mastered ?? 0}</div>
      <div class="stat-label">Mastered</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${commandStats.total}</div>
      <div class="stat-label">Commands Tracked</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${commandStats.missedOpportunities}</div>
      <div class="stat-label">Missed Opportunities</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${commandStats.withKeybinding > 0 ? Math.round((commandStats.usedKeybinding / commandStats.withKeybinding) * 100) : 100}%</div>
      <div class="stat-label">Keybinding Usage</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${conflicts.length}</div>
      <div class="stat-label">Keybinding Conflicts</div>
    </div>
  </div>

  <p class="hint">Tracking mode: ${commandStats.trackingMode} (${Math.round(commandStats.avgConfidence * 100)}% avg confidence)</p>

  ${stats.byLevel ? `
  <h2>Learning Progress</h2>
  <div class="level-bar">
    ${Object.entries(stats.byLevel).map(([level, count]) => 
      count > 0 ? '<div class="level-segment" style="flex:' + count + ';background:' + (levelColors[level as keyof typeof levelColors] ?? '#888') + '">' + count + '</div>' : ''
    ).join('')}
  </div>
  ` : ''}

  <h2>Recently Used</h2>
  ${stats.recentlyUsed.length > 0 ? `
  <table>
    <tr><th>Shortcut</th><th>Level</th><th>Uses</th><th>Streak</th><th>Last Used</th></tr>
    ${recentHtml}
  </table>
  ` : '<div class="empty">No shortcuts tracked yet. Start using keybindings!</div>'}

  <h2>Shortcuts to Learn</h2>
  <p class="hint">Commands with keybindings you've been using via palette or menu.</p>
  ${commandStats.topMissed.length > 0 ? `
  <table>
    <tr><th>Command</th><th>Times Missed</th></tr>
    ${missedHtml}
  </table>
  ` : '<div class="empty">No missed opportunities detected yet.</div>'}

  <h2>Your Annotations</h2>
  ${annotations.length > 0 ? `
  <table>
    <tr><th>Shortcut</th><th>Priority</th><th>Note</th></tr>
    ${annotationsHtml}
  </table>
  ` : '<div class="empty">No annotations yet. Add shortcuts you want to learn!</div>'}

  <h2>Keybinding Conflicts</h2>
  ${conflicts.length > 0 ? `
  <table>
    <tr><th>Key</th><th>Bindings</th><th>Type</th></tr>
    ${conflictsHtml}
  </table>
  ` : '<div class="empty">No keybinding conflicts detected.</div>'}

  <div class="actions">
    <button onclick="refresh()">Refresh</button>
    <button onclick="openAnnotations()">Edit Annotations</button>
    <button class="danger" onclick="resetProgress()">Reset All Progress</button>
  </div>

  <script>
    const vscode = acquireVsCodeApi();
    
    function refresh() {
      vscode.postMessage({ command: 'refresh' });
    }
    
    function resetProgress() {
      if (confirm('Reset all learning progress? This cannot be undone.')) {
        vscode.postMessage({ command: 'resetProgress' });
      }
    }
    
    function openAnnotations() {
      vscode.postMessage({ command: 'openAnnotations' });
    }
  </script>
</body>
</html>`;
  }

  private formatRelativeTime(timestamp: number): string {
    const diff = Date.now() - timestamp;
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (days > 0) return `${days}d ago`;
    if (hours > 0) return `${hours}h ago`;
    if (minutes > 0) return `${minutes}m ago`;
    return 'just now';
  }

  dispose(): void {
    this.panel?.dispose();
  }
}
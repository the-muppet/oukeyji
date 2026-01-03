/**
 * Usage analytics dashboard for Oukeyji Board.
 * Provides a webview showing learning progress and SM-2 statistics.
 */
import * as vscode from 'vscode';
import { CommandTracker, TrackingStats } from '../learning/commands';
import { AnnotationManager } from '../learning/annotations';
import { ConflictDetector } from '../context/conflict-detector';
import { LearningLevel, SpacedRepetitionRecord } from '../learning/tracker';

/**
 * Interface for learning trackers compatible with the dashboard.
 */
interface LearningTrackerInterface {
  getStats(): {
    total: number;
    mastered: number;
    dueForReview: number;
    recentlyUsed: Array<{
      id: string;
      level: LearningLevel;
      count: number;
      streak: number;
      lastUsed: number;
    }>;
    byLevel: Record<LearningLevel, number>;
  };
  getDueForReview(): SpacedRepetitionRecord[];
  shouldShow(id: string): boolean;
  reset(): void;
  demote(id: string): void;
}

/**
 * Manages the analytics dashboard webview panel.
 */
export class AnalyticsDashboard {
  private static instance: AnalyticsDashboard | undefined;
  private panel: vscode.WebviewPanel | undefined;

  private readonly tracker: LearningTrackerInterface;
  private readonly commandTracker: CommandTracker;
  private readonly annotations: AnnotationManager;
  private readonly conflicts: ConflictDetector;

  private constructor(
    tracker: LearningTrackerInterface,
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
    tracker: LearningTrackerInterface,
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
          this.tracker.demote(message.shortcutId);
          await this.refresh();
          vscode.window.showInformationMessage(`Reset "${message.shortcutId}" for review`);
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
    const dueForReview = this.tracker.getDueForReview();
    const commandStats = this.commandTracker.getStats();
    const allAnnotations = this.annotations.getAll();
    const allConflicts = await this.conflicts.getAllConflicts();

    this.panel.webview.html = this.getHtml(stats, dueForReview, commandStats, allAnnotations, allConflicts);
  }

  private getHtml(
    stats: ReturnType<LearningTrackerInterface['getStats']>,
    dueForReview: SpacedRepetitionRecord[],
    commandStats: TrackingStats,
    annotations: ReturnType<AnnotationManager['getAll']>,
    conflicts: Awaited<ReturnType<ConflictDetector['getAllConflicts']>>
  ): string {
    const levelColors: Record<LearningLevel, string> = {
      new: '#888',
      learning: '#f59e0b',
      familiar: '#3b82f6',
      known: '#10b981',
      mastered: '#8b5cf6'
    };

    const recentHtml = stats.recentlyUsed.map(r => `
      <tr>
        <td><code>${this.escapeHtml(r.id)}</code></td>
        <td><span class="level" style="background:${levelColors[r.level]}">${r.level}</span></td>
        <td>${r.count}</td>
        <td>${r.streak > 0 ? r.streak + '×' : '-'}</td>
        <td>${this.formatRelativeTime(r.lastUsed)}</td>
        <td><button class="small" onclick="demote('${this.escapeHtml(r.id)}')">Reset</button></td>
      </tr>
    `).join('');

    const dueHtml = dueForReview.slice(0, 5).map(r => `
      <tr>
        <td><code>${this.escapeHtml(r.id)}</code></td>
        <td>${r.interval}d interval</td>
        <td>${this.formatOverdue(r.nextReviewDue)}</td>
        <td><button class="small primary" onclick="practiceShortcut('${this.escapeHtml(r.id)}')">Practice</button></td>
      </tr>
    `).join('');

    const missedHtml = commandStats.topMissed.slice(0, 5).map(m => `
      <tr>
        <td><code>${this.escapeHtml(m.command)}</code></td>
        <td>${m.count}</td>
      </tr>
    `).join('');

    const annotationsHtml = annotations.slice(0, 5).map(a => `
      <tr>
        <td>${this.escapeHtml(a.keys ?? a.command ?? '-')}</td>
        <td><span class="priority priority-${a.priority}">${a.priority}</span></td>
        <td>${this.escapeHtml(a.note ?? '-')}</td>
      </tr>
    `).join('');

    const conflictsHtml = conflicts.slice(0, 5).map(c => `
      <tr>
        <td><code>${this.escapeHtml(c.key)}</code></td>
        <td>${c.bindings.length}</td>
        <td><span class="conflict-type">${c.conflictType}</span></td>
      </tr>
    `).join('');

    // Calculate retention rate (shortcuts not due / total tracked)
    const retentionRate = stats.total > 0 
      ? Math.round(((stats.total - stats.dueForReview) / stats.total) * 100)
      : 100;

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
      line-height: 1.5;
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
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: 15px;
      margin: 20px 0;
    }
    .stat-card {
      background: var(--vscode-editor-inactiveSelectionBackground);
      padding: 15px;
      border-radius: 8px;
      text-align: center;
    }
    .stat-card.highlight {
      background: var(--vscode-inputValidation-infoBackground);
      border: 1px solid var(--vscode-inputValidation-infoBorder);
    }
    .stat-card.warning {
      background: var(--vscode-inputValidation-warningBackground);
      border: 1px solid var(--vscode-inputValidation-warningBorder);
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
    .level-legend {
      display: flex;
      gap: 15px;
      flex-wrap: wrap;
      margin-top: 8px;
      font-size: 0.85em;
    }
    .level-legend-item {
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .level-dot {
      width: 12px;
      height: 12px;
      border-radius: 50%;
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
    button.small {
      padding: 4px 8px;
      font-size: 0.85em;
    }
    button.primary {
      background: var(--vscode-button-background);
    }
    button.danger {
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
    .overdue {
      color: #ef4444;
      font-weight: bold;
    }
    .due-soon {
      color: #f59e0b;
    }
    .section-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .badge {
      background: #ef4444;
      color: white;
      padding: 2px 8px;
      border-radius: 10px;
      font-size: 0.8em;
      margin-left: 8px;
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
      <div class="stat-value">${stats.mastered}</div>
      <div class="stat-label">Mastered</div>
    </div>
    <div class="stat-card ${stats.dueForReview > 0 ? 'warning' : ''}">
      <div class="stat-value">${stats.dueForReview}</div>
      <div class="stat-label">Due for Review</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${retentionRate}%</div>
      <div class="stat-label">Retention</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${commandStats.missedOpportunities}</div>
      <div class="stat-label">Missed Opportunities</div>
    </div>
    <div class="stat-card">
      <div class="stat-value">${conflicts.length}</div>
      <div class="stat-label">Keybinding Conflicts</div>
    </div>
  </div>

  <p class="hint">
    Tracking mode: ${commandStats.trackingMode} 
    ${commandStats.trackingMode !== 'off' ? `(${Math.round(commandStats.avgConfidence * 100)}% avg confidence)` : ''}
  </p>

  <h2>Learning Progress</h2>
  ${stats.total > 0 ? `
  <div class="level-bar">
    ${Object.entries(stats.byLevel).map(([level, count]) => 
      count > 0 ? `<div class="level-segment" style="flex:${count};background:${levelColors[level as LearningLevel]}">${count}</div>` : ''
    ).join('')}
  </div>
  <div class="level-legend">
    <div class="level-legend-item"><div class="level-dot" style="background:${levelColors.new}"></div> New</div>
    <div class="level-legend-item"><div class="level-dot" style="background:${levelColors.learning}"></div> Learning</div>
    <div class="level-legend-item"><div class="level-dot" style="background:${levelColors.familiar}"></div> Familiar</div>
    <div class="level-legend-item"><div class="level-dot" style="background:${levelColors.known}"></div> Known</div>
    <div class="level-legend-item"><div class="level-dot" style="background:${levelColors.mastered}"></div> Mastered</div>
  </div>
  ` : '<div class="empty">No shortcuts tracked yet. Start using keybindings!</div>'}

  ${dueForReview.length > 0 ? `
  <h2 class="section-header">
    <span>Due for Review <span class="badge">${dueForReview.length}</span></span>
  </h2>
  <p class="hint">These shortcuts need practice to maintain retention.</p>
  <table>
    <tr><th>Shortcut</th><th>Interval</th><th>Status</th><th></th></tr>
    ${dueHtml}
  </table>
  ` : ''}

  <h2>Recently Used</h2>
  ${stats.recentlyUsed.length > 0 ? `
  <table>
    <tr><th>Shortcut</th><th>Level</th><th>Uses</th><th>Streak</th><th>Last Used</th><th></th></tr>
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
    
    function demote(shortcutId) {
      vscode.postMessage({ command: 'demote', shortcutId });
    }
    
    function practiceShortcut(shortcutId) {
      // Could open a practice modal or navigate to the shortcut
      vscode.postMessage({ command: 'practice', shortcutId });
    }
    
    function openAnnotations() {
      vscode.postMessage({ command: 'openAnnotations' });
    }
  </script>
</body>
</html>`;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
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

  private formatOverdue(nextReviewDue: number): string {
    const now = Date.now();
    const diff = now - nextReviewDue;
    
    if (diff <= 0) {
      // Not overdue yet, due soon
      const hoursUntil = Math.floor(-diff / 3600000);
      if (hoursUntil < 24) {
        return `<span class="due-soon">Due in ${hoursUntil}h</span>`;
      }
      const daysUntil = Math.floor(-diff / 86400000);
      return `<span class="due-soon">Due in ${daysUntil}d</span>`;
    }
    
    // Overdue
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    
    if (days > 0) {
      return `<span class="overdue">${days}d overdue</span>`;
    }
    if (hours > 0) {
      return `<span class="overdue">${hours}h overdue</span>`;
    }
    return `<span class="overdue">Just due</span>`;
  }

  dispose(): void {
    this.panel?.dispose();
  }
}
/**
 * Display tier system for Oukeyji Board.
 * Provides quick presets for different user experience levels.
 */
import * as vscode from 'vscode';

/**
 * Individual display components that can be toggled.
 */
export interface DisplayComponents {
  statusBar: boolean;
  statusBarMode: 'compact' | 'expanded';
  ghostHints: boolean;
  tooltipOverlay: boolean;
  codeLens: boolean;
  codeLensStyle: 'compact' | 'expanded' | 'individual';
  missedOpportunityHints: boolean;
  fadeDelayMs: number;
}

/**
 * Predefined display tiers from minimal to maximum feedback.
 */
export type DisplayTier =
  | 'off'           // Everything disabled
  | 'minimal'       // Status bar only
  | 'subtle'        // Status bar + tooltip (default)
  | 'standard'      // Status bar + tooltip + missed opportunity hints
  | 'learning'      // All inline hints + CodeLens
  | 'intensive'     // Maximum feedback for active practice
  | 'custom';       // User-defined combination

/**
 * Tier presets with their component configurations.
 */
export const TIER_PRESETS: Record<Exclude<DisplayTier, 'custom'>, DisplayComponents> = {
  off: {
    statusBar: false,
    statusBarMode: 'compact',
    ghostHints: false,
    tooltipOverlay: false,
    codeLens: false,
    codeLensStyle: 'compact',
    missedOpportunityHints: false,
    fadeDelayMs: 3000
  },
  minimal: {
    statusBar: true,
    statusBarMode: 'compact',
    ghostHints: false,
    tooltipOverlay: false,
    codeLens: false,
    codeLensStyle: 'compact',
    missedOpportunityHints: false,
    fadeDelayMs: 3000
  },
  subtle: {
    statusBar: true,
    statusBarMode: 'compact',
    ghostHints: false,
    tooltipOverlay: true,
    codeLens: false,
    codeLensStyle: 'compact',
    missedOpportunityHints: false,
    fadeDelayMs: 3000
  },
  standard: {
    statusBar: true,
    statusBarMode: 'compact',
    ghostHints: false,
    tooltipOverlay: true,
    codeLens: false,
    codeLensStyle: 'compact',
    missedOpportunityHints: true,
    fadeDelayMs: 4000
  },
  learning: {
    statusBar: true,
    statusBarMode: 'expanded',
    ghostHints: false,
    tooltipOverlay: true,
    codeLens: true,
    codeLensStyle: 'compact',
    missedOpportunityHints: true,
    fadeDelayMs: 5000
  },
  intensive: {
    statusBar: true,
    statusBarMode: 'expanded',
    ghostHints: true,
    tooltipOverlay: false,
    codeLens: true,
    codeLensStyle: 'expanded',
    missedOpportunityHints: true,
    fadeDelayMs: 6000
  }
};

/**
 * descriptions for each tier.
 */
export const TIER_DESCRIPTIONS: Record<DisplayTier, string> = {
  off: 'All hints disabled',
  minimal: 'Status bar only - unobtrusive',
  subtle: 'Status bar + fading tooltip - recommended for most users',
  standard: 'Subtle + missed opportunity hints - gentle learning',
  learning: 'All hints + CodeLens - active practice mode',
  intensive: 'Maximum feedback - dedicated learning sessions',
  custom: 'User-defined combination'
};

/**
 * Manages the current display tier and applies component settings.
 */
export class TierManager {
  private currentTier: DisplayTier = 'subtle';
  private customConfig: DisplayComponents = { ...TIER_PRESETS.subtle };
  private readonly onTierChangeEmitter = new vscode.EventEmitter<DisplayTier>();

  /** Fires when the tier changes. */
  readonly onTierChange = this.onTierChangeEmitter.event;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.loadFromStorage();
  }

  /** Gets the current tier. */
  getTier(): DisplayTier {
    return this.currentTier;
  }

  /** Gets the current component configuration. */
  getConfig(): DisplayComponents {
    if (this.currentTier === 'custom') {
      return { ...this.customConfig };
    }
    return { ...TIER_PRESETS[this.currentTier] };
  }

  /** Sets a predefined tier. */
  setTier(tier: DisplayTier): void {
    this.currentTier = tier;
    this.saveToStorage();
    this.onTierChangeEmitter.fire(tier);
  }

  /** Cycles to the next tier. */
  cycleTier(): DisplayTier {
    const tiers: DisplayTier[] = ['off', 'minimal', 'subtle', 'standard', 'learning', 'intensive'];
    const currentIndex = tiers.indexOf(this.currentTier);
    const nextIndex = (currentIndex + 1) % tiers.length;
    this.setTier(tiers[nextIndex]);
    return tiers[nextIndex];
  }

  /** Sets a custom configuration. */
  setCustomConfig(config: Partial<DisplayComponents>): void {
    this.customConfig = { ...this.customConfig, ...config };
    this.currentTier = 'custom';
    this.saveToStorage();
    this.onTierChangeEmitter.fire('custom');
  }

  /** Toggles a specific component. */
  toggleComponent(component: keyof DisplayComponents): void {
    const current = this.getConfig();
    const value = current[component];

    if (typeof value === 'boolean') {
      this.setCustomConfig({ [component]: !value });
    }
  }

  /** Quick toggle for CodeLens specifically. */
  toggleCodeLens(): boolean {
    const current = this.getConfig();
    this.setCustomConfig({ codeLens: !current.codeLens });
    return !current.codeLens;
  }

  /** Prompts user to select a tier via QuickPick. */
  async selectTier(): Promise<DisplayTier | undefined> {
    const items = (Object.keys(TIER_PRESETS) as DisplayTier[]).map(tier => ({
      label: tier === this.currentTier ? `$(check) ${this.capitalize(tier)}` : this.capitalize(tier),
      description: TIER_DESCRIPTIONS[tier],
      tier
    }));

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'Select display tier',
      title: 'Oukeyji Display Tiers'
    });

    if (selected) {
      this.setTier(selected.tier);
      return selected.tier;
    }
    return undefined;
  }

  /** Prompts user to toggle individual components. */
  async configureComponents(): Promise<void> {
    const current = this.getConfig();

    const items: (vscode.QuickPickItem & { key: keyof DisplayComponents })[] = [
      {
        label: current.statusBar ? '$(check) Status Bar' : '$(circle-outline) Status Bar',
        description: 'Show shortcuts in status bar',
        key: 'statusBar'
      },
      {
        label: current.tooltipOverlay ? '$(check) Tooltip Overlay' : '$(circle-outline) Tooltip Overlay',
        description: 'Fading tooltip at end of line',
        key: 'tooltipOverlay'
      },
      {
        label: current.ghostHints ? '$(check) Ghost Hints' : '$(circle-outline) Ghost Hints',
        description: 'Inline ghost text hints',
        key: 'ghostHints'
      },
      {
        label: current.codeLens ? '$(check) CodeLens' : '$(circle-outline) CodeLens',
        description: 'Hints above current line',
        key: 'codeLens'
      },
      {
        label: current.missedOpportunityHints ? '$(check) Missed Opportunity Hints' : '$(circle-outline) Missed Opportunity Hints',
        description: 'Notify when you could have used a shortcut',
        key: 'missedOpportunityHints'
      }
    ];

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'Toggle components (select to toggle)',
      title: 'Oukeyji Components',
      canPickMany: false
    });

    if (selected) {
      this.toggleComponent(selected.key);
    }
  }

  private capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1);
  }

  private loadFromStorage(): void {
    const stored = this.context.globalState.get<{
      tier: DisplayTier;
      custom: DisplayComponents;
    }>('oukeyji.displayTier');

    if (stored) {
      this.currentTier = stored.tier;
      this.customConfig = stored.custom;
    }
  }

  private saveToStorage(): void {
    this.context.globalState.update('oukeyji.displayTier', {
      tier: this.currentTier,
      custom: this.customConfig
    });
  }

  dispose(): void {
    this.onTierChangeEmitter.dispose();
  }
}

/**
 * Creates a status bar item showing the current tier.
 */
export function createTierStatusBarItem(): vscode.StatusBarItem {
  const item = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    99
  );
  item.command = 'oukeyji.selectTier';
  item.tooltip = 'Click to change Oukeyji display tier';
  item.name = 'Oukeyji Tier';
  return item;
}

/**
 * Updates the tier status bar item.
 */
export function updateTierStatusBarItem(
  item: vscode.StatusBarItem,
  tier: DisplayTier
): void {
  const icons: Record<DisplayTier, string> = {
    off: '$(circle-slash)',
    minimal: '$(circle-outline)',
    subtle: '$(circle-filled)',
    standard: '$(circle-large-filled)',
    learning: '$(mortar-board)',
    intensive: '$(flame)',
    custom: '$(settings-gear)'
  };

  item.text = `${icons[tier]} ${tier}`;
}

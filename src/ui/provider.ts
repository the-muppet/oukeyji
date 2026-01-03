/**
 * UI Provider module
 */
import { HoverPanelProvider, TooltipOverlayProvider } from './hover-panel';
import { GhostHintProvider } from './ghost';
import { StatusBarProvider } from './statusbar';
import { HintCodeLensProvider } from './codelens';

type UIProviders = 'hoverPanel' | 'tooltipOverlay' | 'ghostHints' | 'statusBar' | 'codeLens';


/**
 * UIProvider aggregates all UI components of Oukeyji Board.
 * Provides access to hover panels, tooltip overlays, ghost hints, and status bar.
 */
export class UIProvider {
    public readonly hoverPanel: HoverPanelProvider;
    public readonly tooltipOverlay: TooltipOverlayProvider
    public readonly ghostHints: GhostHintProvider;
    public readonly statusBar: StatusBarProvider;
    public readonly codeLens: HintCodeLensProvider;

    /** Initializes all UI components. */
    constructor() {
        this.hoverPanel = new HoverPanelProvider();
        this.tooltipOverlay = new TooltipOverlayProvider();
        this.ghostHints = new GhostHintProvider();
        this.statusBar = new StatusBarProvider();
        this.codeLens = new HintCodeLensProvider();
    }

    getProvider(provider: UIProviders) {
        const providerMap: Record<UIProviders, any> = {
            hoverPanel: this.hoverPanel,
            tooltipOverlay: this.tooltipOverlay,
            ghostHints: this.ghostHints,
            statusBar: this.statusBar,
            codeLens: this.codeLens,
        };
        return providerMap[provider];
    }
    
    /** Disposes all UI components. */
    dispose(): void {
        this.hoverPanel.dispose();
        this.tooltipOverlay.dispose();
        this.ghostHints.dispose();
        this.statusBar.dispose();
    };
}

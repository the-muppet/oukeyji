/**
 * Tests for display tier system.
 */
import * as assert from 'assert';
import { TIER_PRESETS, TIER_DESCRIPTIONS, DisplayTier, DisplayComponents } from '../../ui/tiers';

suite('Display Tiers', () => {
  suite('TIER_PRESETS', () => {
    test('all preset tiers are defined', () => {
      const expectedTiers: DisplayTier[] = ['off', 'minimal', 'subtle', 'standard', 'learning', 'intensive'];
      for (const tier of expectedTiers) {
        assert.ok(tier in TIER_PRESETS, `Missing preset for tier: ${tier}`);
      }
    });

    test('all presets have required component fields', () => {
      const requiredFields: (keyof DisplayComponents)[] = [
        'statusBar',
        'statusBarMode',
        'ghostHints',
        'tooltipOverlay',
        'codeLens',
        'codeLensStyle',
        'missedOpportunityHints',
        'fadeDelayMs'
      ];

      for (const [tier, config] of Object.entries(TIER_PRESETS)) {
        for (const field of requiredFields) {
          assert.ok(
            field in config,
            `Tier ${tier} missing field: ${field}`
          );
        }
      }
    });

    test('off tier has everything disabled', () => {
      const off = TIER_PRESETS.off;
      assert.strictEqual(off.statusBar, false, 'statusBar should be off');
      assert.strictEqual(off.ghostHints, false, 'ghostHints should be off');
      assert.strictEqual(off.tooltipOverlay, false, 'tooltipOverlay should be off');
      assert.strictEqual(off.codeLens, false, 'codeLens should be off');
      assert.strictEqual(off.missedOpportunityHints, false, 'missedOpportunityHints should be off');
    });

    test('minimal tier has only status bar enabled', () => {
      const minimal = TIER_PRESETS.minimal;
      assert.strictEqual(minimal.statusBar, true, 'statusBar should be on');
      assert.strictEqual(minimal.statusBarMode, 'compact', 'statusBarMode should be compact');
      assert.strictEqual(minimal.ghostHints, false, 'ghostHints should be off');
      assert.strictEqual(minimal.tooltipOverlay, false, 'tooltipOverlay should be off');
      assert.strictEqual(minimal.codeLens, false, 'codeLens should be off');
    });

    test('subtle tier adds tooltip overlay', () => {
      const subtle = TIER_PRESETS.subtle;
      assert.strictEqual(subtle.statusBar, true, 'statusBar should be on');
      assert.strictEqual(subtle.tooltipOverlay, true, 'tooltipOverlay should be on');
      assert.strictEqual(subtle.ghostHints, false, 'ghostHints should be off');
      assert.strictEqual(subtle.codeLens, false, 'codeLens should be off');
    });

    test('standard tier adds missed opportunity hints', () => {
      const standard = TIER_PRESETS.standard;
      assert.strictEqual(standard.statusBar, true);
      assert.strictEqual(standard.tooltipOverlay, true);
      assert.strictEqual(standard.missedOpportunityHints, true, 'missedOpportunityHints should be on');
      assert.strictEqual(standard.codeLens, false, 'codeLens still off in standard');
    });

    test('learning tier enables CodeLens', () => {
      const learning = TIER_PRESETS.learning;
      assert.strictEqual(learning.statusBar, true);
      assert.strictEqual(learning.statusBarMode, 'expanded', 'statusBarMode should be expanded');
      assert.strictEqual(learning.codeLens, true, 'codeLens should be on');
      assert.strictEqual(learning.codeLensStyle, 'compact');
      assert.strictEqual(learning.missedOpportunityHints, true);
    });

    test('intensive tier has maximum feedback', () => {
      const intensive = TIER_PRESETS.intensive;
      assert.strictEqual(intensive.statusBar, true);
      assert.strictEqual(intensive.statusBarMode, 'expanded');
      assert.strictEqual(intensive.ghostHints, true, 'ghostHints should be on');
      assert.strictEqual(intensive.codeLens, true, 'codeLens should be on');
      assert.strictEqual(intensive.codeLensStyle, 'expanded');
      assert.strictEqual(intensive.missedOpportunityHints, true);
      // In intensive, tooltipOverlay is off because ghostHints is on (they're mutually exclusive)
      assert.strictEqual(intensive.tooltipOverlay, false);
    });

    test('fadeDelayMs increases with tier intensity', () => {
      assert.ok(
        TIER_PRESETS.off.fadeDelayMs <= TIER_PRESETS.minimal.fadeDelayMs,
        'off <= minimal'
      );
      assert.ok(
        TIER_PRESETS.subtle.fadeDelayMs <= TIER_PRESETS.standard.fadeDelayMs,
        'subtle <= standard'
      );
      assert.ok(
        TIER_PRESETS.standard.fadeDelayMs <= TIER_PRESETS.learning.fadeDelayMs,
        'standard <= learning'
      );
      assert.ok(
        TIER_PRESETS.learning.fadeDelayMs <= TIER_PRESETS.intensive.fadeDelayMs,
        'learning <= intensive'
      );
    });
  });

  suite('TIER_DESCRIPTIONS', () => {
    test('all tiers have descriptions', () => {
      const allTiers: DisplayTier[] = ['off', 'minimal', 'subtle', 'standard', 'learning', 'intensive', 'custom'];
      for (const tier of allTiers) {
        assert.ok(tier in TIER_DESCRIPTIONS, `Missing description for tier: ${tier}`);
        assert.ok(TIER_DESCRIPTIONS[tier].length > 0, `Empty description for tier: ${tier}`);
      }
    });

    test('descriptions are human-readable', () => {
      // Each description should contain at least 2 words
      for (const [tier, desc] of Object.entries(TIER_DESCRIPTIONS)) {
        const words = desc.split(' ').filter(w => w.length > 0);
        assert.ok(words.length >= 2, `Description for ${tier} should have 2+ words: "${desc}"`);
      }
    });
  });

  suite('Tier Component Logic', () => {
    test('ghostHints and tooltipOverlay are mutually exclusive in presets', () => {
      for (const [tier, config] of Object.entries(TIER_PRESETS)) {
        // If both are true, that's a conflict
        const bothOn = config.ghostHints && config.tooltipOverlay;
        assert.strictEqual(
          bothOn,
          false,
          `Tier ${tier} has both ghostHints and tooltipOverlay enabled`
        );
      }
    });

    test('codeLensStyle is valid enum value', () => {
      const validStyles = ['compact', 'expanded', 'individual'];
      for (const [tier, config] of Object.entries(TIER_PRESETS)) {
        assert.ok(
          validStyles.includes(config.codeLensStyle),
          `Tier ${tier} has invalid codeLensStyle: ${config.codeLensStyle}`
        );
      }
    });

    test('statusBarMode is valid enum value', () => {
      const validModes = ['compact', 'expanded'];
      for (const [tier, config] of Object.entries(TIER_PRESETS)) {
        assert.ok(
          validModes.includes(config.statusBarMode),
          `Tier ${tier} has invalid statusBarMode: ${config.statusBarMode}`
        );
      }
    });
  });
});

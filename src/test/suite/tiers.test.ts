/**
 * Tests for display tier system.
 */
import * as assert from 'assert';
import { TIER_PRESETS, TIER_DESCRIPTIONS, DisplayTier, DisplayComponents } from '../../ui/tiers';

suite('Display Tiers', () => {
  suite('TIER_PRESETS', () => {
    const expectedTiers = ['off', 'minimal', 'subtle', 'standard', 'learning', 'intensive'] as const;
    type PresetTier = typeof expectedTiers[number];
    const requiredFields: (keyof DisplayComponents)[] = [
      'statusBar', 'statusBarMode', 'ghostHints', 'tooltipOverlay',
      'codeLens', 'codeLensStyle', 'missedOpportunityHints', 'fadeDelayMs'
    ];

    test('all tiers defined with required fields', () => {
      for (const tier of expectedTiers) {
        assert.ok(tier in TIER_PRESETS, `Missing preset: ${tier}`);
        for (const field of requiredFields) {
          assert.ok(field in TIER_PRESETS[tier], `${tier} missing: ${field}`);
        }
      }
    });

    test('tier progression has correct component escalation', () => {
      const { off, minimal, subtle, standard, learning, intensive } = TIER_PRESETS;

      // Off: everything disabled
      assert.strictEqual(off.statusBar, false);
      assert.strictEqual(off.ghostHints, false);
      assert.strictEqual(off.tooltipOverlay, false);
      assert.strictEqual(off.codeLens, false);
      assert.strictEqual(off.missedOpportunityHints, false);

      // Minimal: only status bar
      assert.strictEqual(minimal.statusBar, true);
      assert.strictEqual(minimal.statusBarMode, 'compact');
      assert.strictEqual(minimal.codeLens, false);

      // Subtle: adds tooltip overlay
      assert.strictEqual(subtle.statusBar, true);
      assert.strictEqual(subtle.tooltipOverlay, true);
      assert.strictEqual(subtle.codeLens, false);

      // Standard: adds missed opportunity hints
      assert.strictEqual(standard.tooltipOverlay, true);
      assert.strictEqual(standard.missedOpportunityHints, true);
      assert.strictEqual(standard.codeLens, false);

      // Learning: enables CodeLens
      assert.strictEqual(learning.statusBarMode, 'expanded');
      assert.strictEqual(learning.codeLens, true);
      assert.strictEqual(learning.codeLensStyle, 'compact');

      // Intensive: maximum feedback with ghost hints
      assert.strictEqual(intensive.statusBarMode, 'expanded');
      assert.strictEqual(intensive.ghostHints, true);
      assert.strictEqual(intensive.codeLens, true);
      assert.strictEqual(intensive.codeLensStyle, 'expanded');
    });

    test('ghostHints and tooltipOverlay are mutually exclusive', () => {
      for (const [tier, config] of Object.entries(TIER_PRESETS)) {
        assert.strictEqual(
          config.ghostHints && config.tooltipOverlay,
          false,
          `${tier} has both ghostHints and tooltipOverlay enabled`
        );
      }
    });

    test('fadeDelayMs increases with tier intensity', () => {
      const tiers = ['off', 'minimal', 'subtle', 'standard', 'learning', 'intensive'] as const;
      for (let i = 1; i < tiers.length; i++) {
        const prev = TIER_PRESETS[tiers[i - 1]].fadeDelayMs;
        const curr = TIER_PRESETS[tiers[i]].fadeDelayMs;
        assert.ok(curr >= prev, `${tiers[i]} fadeDelayMs should be >= ${tiers[i - 1]}`);
      }
    });
  });

  suite('TIER_DESCRIPTIONS', () => {
    test('all tiers have non-empty descriptions', () => {
      const allTiers: DisplayTier[] = ['off', 'minimal', 'subtle', 'standard', 'learning', 'intensive', 'custom'];
      for (const tier of allTiers) {
        assert.ok(tier in TIER_DESCRIPTIONS, `Missing description: ${tier}`);
        assert.ok(TIER_DESCRIPTIONS[tier].length > 0, `Empty description: ${tier}`);
      }
    });
  });
});
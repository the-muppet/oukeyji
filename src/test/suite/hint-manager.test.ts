/**
 * Tests for HintManager (unified hint display).
 */
import * as assert from 'assert';
import { HintManager, DisplayMode } from '../../ui/hint-manager';

suite('HintManager', () => {
  let manager: HintManager;

  setup(() => {
    manager = new HintManager();
  });

  teardown(() => {
    manager.dispose();
  });

  suite('Enable/Disable', () => {
    test('starts enabled, toggle alternates state', () => {
      assert.strictEqual(manager.isEnabled(), true);
      manager.toggle();
      assert.strictEqual(manager.isEnabled(), false);
      manager.toggle();
      assert.strictEqual(manager.isEnabled(), true);
    });
  });

  suite('Display Mode', () => {
    test('default mode is none before first update', () => {
      assert.strictEqual(manager.getMode(), 'none');
    });

    test('setMode accepts all valid modes', () => {
      const modes: DisplayMode[] = ['vertical', 'compact', 'ghost', 'none'];
      for (const mode of modes) {
        manager.setMode(mode);
        assert.strictEqual(manager.getConfig().preferredMode, mode);
      }
    });

    test('cycleMode changes preferred mode', () => {
      const initial = manager.getConfig().preferredMode;
      manager.cycleMode();
      assert.notStrictEqual(manager.getConfig().preferredMode, initial);
    });
  });

  suite('Configuration', () => {
    test('getConfig returns complete configuration', () => {
      const config = manager.getConfig();

      assert.ok('preferredMode' in config);
      assert.ok('fallbackMode' in config);
      assert.ok('showStatusBar' in config);
      assert.ok('fadeDelayMs' in config);
      assert.ok('maxHints' in config);
      assert.ok('theme' in config);
      assert.ok('verticalMinLines' in config);
    });

    test('setConfig updates specified values, preserves others', () => {
      const original = manager.getConfig();
      manager.setConfig({ fadeDelayMs: 5000, maxHints: 6 });

      const updated = manager.getConfig();
      assert.strictEqual(updated.fadeDelayMs, 5000);
      assert.strictEqual(updated.maxHints, 6);
      assert.strictEqual(updated.preferredMode, original.preferredMode);
    });

    test('constructor accepts partial config', () => {
      const custom = new HintManager({
        preferredMode: 'ghost',
        fadeDelayMs: 3000
      });

      const config = custom.getConfig();
      assert.strictEqual(config.preferredMode, 'ghost');
      assert.strictEqual(config.fadeDelayMs, 3000);
      assert.ok(config.maxHints > 0);

      custom.dispose();
    });
  });

  suite('Theme', () => {
    test('setTheme updates specified values, preserves others', () => {
      const original = manager.getConfig().theme;
      manager.setTheme({ textOpacity: 0.5, fontSize: 14 });

      const updated = manager.getConfig().theme;
      assert.strictEqual(updated.textOpacity, 0.5);
      assert.strictEqual(updated.fontSize, 14);
      assert.strictEqual(updated.borderRadius, original.borderRadius);
    });
  });

  suite('Clear', () => {
    test('clear does not throw when no editor', () => {
      assert.doesNotThrow(() => manager.clear());
    });
  });
});
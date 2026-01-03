/**
 * Tests for HintManager (unified hint display).
 */
import * as assert from 'assert';
import { HintManager, DisplayMode, HintManagerConfig } from '../../ui/hint-manager';
import { ShortcutDefinition } from '../../shortcuts/definitions';

suite('HintManager', () => {
  let manager: HintManager;

  const mockShortcuts: ShortcutDefinition[] = [
    {
      id: 'test-1',
      keys: 'Ctrl+T',
      description: 'Test shortcut 1',
      command: 'test.command1',
      contexts: ['symbol'],
      priority: 100,
      category: 'navigation'
    },
    {
      id: 'test-2',
      keys: 'Ctrl+Shift+T',
      description: 'Test shortcut 2',
      command: 'test.command2',
      contexts: ['symbol'],
      priority: 90,
      category: 'refactor'
    }
  ];

  setup(() => {
    manager = new HintManager();
  });

  teardown(() => {
    manager.dispose();
  });

  suite('Enable/Disable', () => {
    test('starts enabled by default', () => {
      assert.strictEqual(manager.isEnabled(), true);
    });

    test('toggle() alternates state', () => {
      assert.strictEqual(manager.isEnabled(), true);
      manager.toggle();
      assert.strictEqual(manager.isEnabled(), false);
      manager.toggle();
      assert.strictEqual(manager.isEnabled(), true);
    });
  });

  suite('Display Mode', () => {
    test('default mode is none (before first update)', () => {
      // getMode() returns current active mode, which starts as 'none'
      assert.strictEqual(manager.getMode(), 'none');
    });

    test('setMode changes preferred mode', () => {
      manager.setMode('ghost');
      const config = manager.getConfig();
      assert.strictEqual(config.preferredMode, 'ghost');
    });

    test('cycleMode cycles through modes', () => {
      const config1 = manager.getConfig();
      const initialMode = config1.preferredMode;

      manager.cycleMode();
      const config2 = manager.getConfig();

      // Mode should have changed
      assert.notStrictEqual(config2.preferredMode, initialMode);
    });
  });

  suite('Configuration', () => {
    test('getConfig returns current configuration', () => {
      const config = manager.getConfig();

      assert.ok('preferredMode' in config);
      assert.ok('fallbackMode' in config);
      assert.ok('showStatusBar' in config);
      assert.ok('fadeDelayMs' in config);
      assert.ok('maxHints' in config);
      assert.ok('theme' in config);
    });

    test('setConfig updates configuration', () => {
      manager.setConfig({ fadeDelayMs: 5000, maxHints: 6 });

      const config = manager.getConfig();
      assert.strictEqual(config.fadeDelayMs, 5000);
      assert.strictEqual(config.maxHints, 6);
    });

    test('setConfig preserves unspecified values', () => {
      const original = manager.getConfig();
      manager.setConfig({ fadeDelayMs: 9999 });

      const updated = manager.getConfig();
      assert.strictEqual(updated.fadeDelayMs, 9999);
      assert.strictEqual(updated.maxHints, original.maxHints);
      assert.strictEqual(updated.preferredMode, original.preferredMode);
    });

    test('constructor accepts partial config', () => {
      const customManager = new HintManager({
        preferredMode: 'ghost',
        fadeDelayMs: 3000
      });

      const config = customManager.getConfig();
      assert.strictEqual(config.preferredMode, 'ghost');
      assert.strictEqual(config.fadeDelayMs, 3000);
      // Defaults should be applied for unspecified
      assert.ok(config.maxHints > 0);

      customManager.dispose();
    });
  });

  suite('Theme', () => {
    test('setTheme updates theme properties', () => {
      manager.setTheme({ textOpacity: 0.5 });

      const config = manager.getConfig();
      assert.strictEqual(config.theme.textOpacity, 0.5);
    });

    test('setTheme preserves unspecified theme values', () => {
      const original = manager.getConfig().theme;
      manager.setTheme({ fontSize: 14 });

      const updated = manager.getConfig().theme;
      assert.strictEqual(updated.fontSize, 14);
      assert.strictEqual(updated.textOpacity, original.textOpacity);
      assert.strictEqual(updated.borderRadius, original.borderRadius);
    });
  });

  suite('Clear', () => {
    test('clear does not throw when no editor', () => {
      assert.doesNotThrow(() => {
        manager.clear();
      });
    });
  });

  suite('Display Mode Values', () => {
    const modes: DisplayMode[] = ['vertical', 'compact', 'ghost', 'none'];

    for (const mode of modes) {
      test(`setMode accepts '${mode}'`, () => {
        manager.setMode(mode);
        const config = manager.getConfig();
        assert.strictEqual(config.preferredMode, mode);
      });
    }
  });

  suite('Default Configuration Values', () => {
    test('default preferredMode is vertical', () => {
      const config = manager.getConfig();
      assert.strictEqual(config.preferredMode, 'vertical');
    });

    test('default fallbackMode is compact', () => {
      const config = manager.getConfig();
      assert.strictEqual(config.fallbackMode, 'compact');
    });

    test('default showStatusBar is true', () => {
      const config = manager.getConfig();
      assert.strictEqual(config.showStatusBar, true);
    });

    test('default maxHints is 4', () => {
      const config = manager.getConfig();
      assert.strictEqual(config.maxHints, 4);
    });

    test('default verticalMinLines is 2', () => {
      const config = manager.getConfig();
      assert.strictEqual(config.verticalMinLines, 2);
    });
  });
});

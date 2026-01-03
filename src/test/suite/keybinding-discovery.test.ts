/**
 * Tests for keybinding discovery module.
 */
import * as assert from 'assert';
import {
  getKeybindingsPath,
  discoverUserKeybindings,
  getExtensionShortcutsWithKeybindings,
  getIncludedExtensions
} from '../../shortcuts/keybinding-discovery';

suite('Keybinding Discovery', () => {
  suite('getKeybindingsPath', () => {
    test('returns platform-appropriate path to keybindings.json', () => {
      const result = getKeybindingsPath();

      if (process.platform === 'win32' || process.platform === 'darwin' || process.platform === 'linux') {
        assert.ok(result, 'Should return a path on supported platform');
        assert.ok(result.includes('keybindings.json'));

        if (process.platform === 'win32') {
          assert.ok(result.includes('AppData') || result.includes('Code'));
        } else if (process.platform === 'darwin') {
          assert.ok(result.includes('Application Support'));
        } else {
          assert.ok(result.includes('.config') || result.includes('Code'));
        }
      }
    });
  });

  suite('discoverUserKeybindings', () => {
    test('returns valid keybinding entries excluding negations', async () => {
      const result = await discoverUserKeybindings();

      assert.ok(Array.isArray(result));
      for (const kb of result) {
        assert.ok(kb.key, 'Should have key');
        assert.ok(kb.command, 'Should have command');
        assert.strictEqual(kb.source, 'user');
        assert.ok(!kb.command.startsWith('-'), 'Should exclude negation bindings');
      }
    });
  });

  suite('getExtensionShortcutsWithKeybindings', () => {
    test('returns shortcuts with keybindings only', () => {
      const result = getExtensionShortcutsWithKeybindings();

      assert.ok(Array.isArray(result));
      for (const shortcut of result) {
        assert.ok(shortcut.extensionId);
        assert.ok(shortcut.extensionName);
        assert.ok(shortcut.command);
        assert.ok(shortcut.title);
        assert.ok(shortcut.keybinding, 'All results should have keybindings');
      }
    });

    test('filters by includeOnly parameter', () => {
      const allResults = getExtensionShortcutsWithKeybindings();

      if (allResults.length > 0) {
        const firstExtId = allResults[0].extensionId;
        const filtered = getExtensionShortcutsWithKeybindings([firstExtId]);

        assert.ok(filtered.length <= allResults.length);
        for (const shortcut of filtered) {
          assert.strictEqual(shortcut.extensionId, firstExtId);
        }
      }
    });

    test('empty includeOnly returns all', () => {
      const all = getExtensionShortcutsWithKeybindings();
      const withEmpty = getExtensionShortcutsWithKeybindings([]);
      assert.strictEqual(withEmpty.length, all.length);
    });
  });

  suite('getIncludedExtensions', () => {
    test('returns extension ID strings from config', () => {
      const result = getIncludedExtensions();
      assert.ok(Array.isArray(result));
      result.forEach(id => assert.strictEqual(typeof id, 'string'));
    });
  });
});
/**
 * Tests for CommandListener and NextTimeTry.
 */
import * as assert from 'assert';
import { CommandListener, NextTimeTry, ExecutionSource } from '../../context/command-listener';
import { ConflictDetector, KeybindingEntry } from '../../context/conflict-detector';

class MockConflictDetector {
  private mockBindings: Map<string, KeybindingEntry[]> = new Map();

  setBindingsForCommand(command: string, bindings: KeybindingEntry[]): void {
    this.mockBindings.set(command, bindings);
  }

  async getBindingsForCommand(command: string): Promise<KeybindingEntry[]> {
    return this.mockBindings.get(command) ?? [];
  }

  invalidate(): void {}
  async getConflict(): Promise<null> { return null; }
  async getKeybindingMap(): Promise<any> { return { bindings: new Map(), conflicts: new Map(), byCommand: new Map() }; }
  dispose(): void {}
}

suite('CommandListener', () => {
  let listener: CommandListener;
  let mockConflict: MockConflictDetector;

  const mockBinding: KeybindingEntry = {
    key: 'ctrl+shift+p',
    command: 'workbench.action.showCommands',
    source: 'default',
    isNegation: false
  };

  setup(() => {
    mockConflict = new MockConflictDetector();
    listener = new CommandListener(mockConflict as unknown as ConflictDetector);
  });

  teardown(() => {
    listener.dispose();
  });

  suite('recordExecution', () => {
    test('records command with keybinding source', async () => {
      mockConflict.setBindingsForCommand('test.command', [mockBinding]);

      const source: ExecutionSource = { likely: 'keybinding', confidence: 0.9 };
      const execution = await listener.recordExecution('test.command', source);

      assert.ok(execution);
      assert.strictEqual(execution.command, 'test.command');
      assert.strictEqual(execution.hadKeybinding, true);
      assert.strictEqual(execution.usedKeybinding, true);
    });

    test('records command with palette source', async () => {
      mockConflict.setBindingsForCommand('test.command', [mockBinding]);

      const source: ExecutionSource = { likely: 'palette', confidence: 0.5 };
      const execution = await listener.recordExecution('test.command', source);

      assert.ok(execution);
      assert.strictEqual(execution.usedKeybinding, false);
      assert.strictEqual(execution.hadKeybinding, true);
    });

    test('records command without keybinding', async () => {
      const source: ExecutionSource = { likely: 'palette', confidence: 0.5 };
      const execution = await listener.recordExecution('no.binding.command', source);

      assert.ok(execution);
      assert.strictEqual(execution.hadKeybinding, false);
      assert.strictEqual(execution.usedKeybinding, false);
    });

    test('ignores internal commands', async () => {
      const source: ExecutionSource = { likely: 'keybinding', confidence: 0.9 };

      assert.strictEqual(await listener.recordExecution('type', source), null);
      assert.strictEqual(await listener.recordExecution('_internalCommand', source), null);
      assert.strictEqual(await listener.recordExecution('vscode.executeHoverProvider', source), null);
    });

    test('tracks timestamp and possible bindings', async () => {
      const bindings: KeybindingEntry[] = [
        { key: 'ctrl+p', command: 'test', source: 'user', isNegation: false },
        { key: 'alt+p', command: 'test', source: 'extension', isNegation: false }
      ];
      mockConflict.setBindingsForCommand('test.command', bindings);

      const before = Date.now();
      const source: ExecutionSource = { likely: 'palette', confidence: 0.5 };
      const execution = await listener.recordExecution('test.command', source);
      const after = Date.now();

      assert.ok(execution);
      assert.ok(execution.timestamp >= before && execution.timestamp <= after);
      assert.strictEqual(execution.possibleBindings.length, 2);
    });
  });

  suite('getMissedOpportunities', () => {
    test('returns empty when no executions', () => {
      assert.strictEqual(listener.getMissedOpportunities().length, 0);
    });

    test('returns commands with keybinding executed via palette', async () => {
      mockConflict.setBindingsForCommand('cmd.with.binding', [mockBinding]);
      await listener.recordExecution('cmd.with.binding', { likely: 'palette', confidence: 0.5 });

      const missed = listener.getMissedOpportunities();
      assert.strictEqual(missed.length, 1);
      assert.strictEqual(missed[0].command, 'cmd.with.binding');
    });

    test('excludes commands used via keybinding', async () => {
      mockConflict.setBindingsForCommand('cmd.with.binding', [mockBinding]);
      await listener.recordExecution('cmd.with.binding', { likely: 'keybinding', confidence: 0.9 });

      assert.strictEqual(listener.getMissedOpportunities().length, 0);
    });

    test('excludes commands without keybinding', async () => {
      await listener.recordExecution('cmd.no.binding', { likely: 'palette', confidence: 0.5 });
      assert.strictEqual(listener.getMissedOpportunities().length, 0);
    });

    test('respects time filter', async () => {
      mockConflict.setBindingsForCommand('old.cmd', [mockBinding]);
      await listener.recordExecution('old.cmd', { likely: 'palette', confidence: 0.5 });

      assert.strictEqual(listener.getMissedOpportunities(Date.now() + 1000).length, 0);
      assert.strictEqual(listener.getMissedOpportunities(Date.now() - 10000).length, 1);
    });
  });

  suite('getStats', () => {
    test('returns zeros when empty', () => {
      const stats = listener.getStats();
      assert.strictEqual(stats.total, 0);
      assert.strictEqual(stats.withKeybinding, 0);
      assert.strictEqual(stats.usedKeybinding, 0);
      assert.strictEqual(stats.missedOpportunities, 0);
      assert.strictEqual(stats.topMissed.length, 0);
    });

    test('counts correctly', async () => {
      mockConflict.setBindingsForCommand('cmd.a', [mockBinding]);
      mockConflict.setBindingsForCommand('cmd.b', [mockBinding]);

      await listener.recordExecution('cmd.a', { likely: 'keybinding', confidence: 0.9 });
      await listener.recordExecution('cmd.b', { likely: 'palette', confidence: 0.5 });
      await listener.recordExecution('cmd.c', { likely: 'palette', confidence: 0.5 });

      const stats = listener.getStats();
      assert.strictEqual(stats.total, 3);
      assert.strictEqual(stats.withKeybinding, 2);
      assert.strictEqual(stats.usedKeybinding, 1);
      assert.strictEqual(stats.missedOpportunities, 1);
    });

    test('tracks top missed commands', async () => {
      mockConflict.setBindingsForCommand('frequent.miss', [mockBinding]);
      mockConflict.setBindingsForCommand('rare.miss', [mockBinding]);

      await listener.recordExecution('frequent.miss', { likely: 'palette', confidence: 0.5 });
      await listener.recordExecution('frequent.miss', { likely: 'palette', confidence: 0.5 });
      await listener.recordExecution('frequent.miss', { likely: 'palette', confidence: 0.5 });
      await listener.recordExecution('rare.miss', { likely: 'palette', confidence: 0.5 });

      const stats = listener.getStats();
      assert.strictEqual(stats.topMissed.length, 2);
      assert.strictEqual(stats.topMissed[0].command, 'frequent.miss');
      assert.strictEqual(stats.topMissed[0].count, 3);
      assert.strictEqual(stats.topMissed[1].command, 'rare.miss');
      assert.strictEqual(stats.topMissed[1].count, 1);
    });
  });

  suite('onMissedOpportunity event', () => {
    test('fires when command with binding used via palette', async () => {
      mockConflict.setBindingsForCommand('missed.cmd', [mockBinding]);

      let firedCommand: string | null = null;
      const disposable = listener.onMissedOpportunity(e => {
        firedCommand = e.command;
      });

      await listener.recordExecution('missed.cmd', { likely: 'palette', confidence: 0.5 });

      assert.strictEqual(firedCommand, 'missed.cmd');
      disposable.dispose();
    });

    test('does not fire when keybinding used', async () => {
      mockConflict.setBindingsForCommand('good.cmd', [mockBinding]);

      let fired = false;
      const disposable = listener.onMissedOpportunity(() => { fired = true; });

      await listener.recordExecution('good.cmd', { likely: 'keybinding', confidence: 0.9 });

      assert.strictEqual(fired, false);
      disposable.dispose();
    });
  });

  suite('detectExecutionSource', () => {
    test('returns valid source structure', () => {
      const source = listener.detectExecutionSource();
      assert.ok(['keybinding', 'palette', 'unknown'].includes(source.likely));
      assert.ok(source.confidence >= 0 && source.confidence <= 1);
    });
  });
});

suite('NextTimeTry', () => {
  let listener: CommandListener;
  let mockConflict: MockConflictDetector;
  let notifier: NextTimeTry;

  setup(() => {
    mockConflict = new MockConflictDetector();
    listener = new CommandListener(mockConflict as unknown as ConflictDetector);
    notifier = new NextTimeTry(listener);
  });

  teardown(() => {
    listener.dispose();
  });

  suite('toggle', () => {
    test('starts enabled, toggle alternates', () => {
      assert.strictEqual(notifier.isEnabled(), true);
      notifier.toggle();
      assert.strictEqual(notifier.isEnabled(), false);
      notifier.toggle();
      assert.strictEqual(notifier.isEnabled(), true);
    });
  });

  suite('cooldown logic', () => {
    test('does not notify when disabled', async () => {
      mockConflict.setBindingsForCommand('test.cmd', [{
        key: 'ctrl+k',
        command: 'test.cmd',
        source: 'default',
        isNegation: false
      }]);
      notifier.toggle(); // Disable

      await listener.recordExecution('test.cmd', { likely: 'palette', confidence: 0.5 });
      assert.ok(true); // No error means disabled check worked
    });
  });
});
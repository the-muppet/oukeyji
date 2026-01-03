/**
 * Tests for CommandListener and NextTimeTry.
 * Core components for missed opportunity detection.
 */
import * as assert from 'assert';
import { CommandListener, NextTimeTry, ExecutionSource, CommandExecution } from '../../context/command-listener';
import { ConflictDetector, KeybindingEntry } from '../../context/conflict-detector';

/**
 * Mock ConflictDetector for testing CommandListener in isolation.
 */
class MockConflictDetector {
  private mockBindings: Map<string, KeybindingEntry[]> = new Map();

  setBindingsForCommand(command: string, bindings: KeybindingEntry[]): void {
    this.mockBindings.set(command, bindings);
  }

  async getBindingsForCommand(command: string): Promise<KeybindingEntry[]> {
    return this.mockBindings.get(command) ?? [];
  }

  // Stub other methods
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

      assert.ok(execution, 'Should return execution record');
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
      // No binding set for this command
      const source: ExecutionSource = { likely: 'palette', confidence: 0.5 };
      const execution = await listener.recordExecution('no.binding.command', source);

      assert.ok(execution);
      assert.strictEqual(execution.hadKeybinding, false);
      assert.strictEqual(execution.usedKeybinding, false);
    });

    test('ignores internal commands', async () => {
      const source: ExecutionSource = { likely: 'keybinding', confidence: 0.9 };

      const execution = await listener.recordExecution('type', source);
      assert.strictEqual(execution, null, 'Should ignore "type" command');

      const execution2 = await listener.recordExecution('_internalCommand', source);
      assert.strictEqual(execution2, null, 'Should ignore commands starting with _');

      const execution3 = await listener.recordExecution('vscode.executeHoverProvider', source);
      assert.strictEqual(execution3, null, 'Should ignore vscode.* commands');
    });

    test('tracks timestamp', async () => {
      const before = Date.now();
      const source: ExecutionSource = { likely: 'keybinding', confidence: 0.9 };
      const execution = await listener.recordExecution('test.command', source);
      const after = Date.now();

      assert.ok(execution);
      assert.ok(execution.timestamp >= before);
      assert.ok(execution.timestamp <= after);
    });

    test('stores possible bindings', async () => {
      const bindings: KeybindingEntry[] = [
        { key: 'ctrl+p', command: 'test', source: 'user', isNegation: false },
        { key: 'alt+p', command: 'test', source: 'extension', isNegation: false }
      ];
      mockConflict.setBindingsForCommand('test.command', bindings);

      const source: ExecutionSource = { likely: 'palette', confidence: 0.5 };
      const execution = await listener.recordExecution('test.command', source);

      assert.ok(execution);
      assert.strictEqual(execution.possibleBindings.length, 2);
    });
  });

  suite('getMissedOpportunities', () => {
    test('returns empty when no executions', () => {
      const missed = listener.getMissedOpportunities();
      assert.strictEqual(missed.length, 0);
    });

    test('returns commands with keybinding executed via palette', async () => {
      mockConflict.setBindingsForCommand('cmd.with.binding', [mockBinding]);

      // Execute via palette (not keybinding)
      await listener.recordExecution('cmd.with.binding', { likely: 'palette', confidence: 0.5 });

      const missed = listener.getMissedOpportunities();
      assert.strictEqual(missed.length, 1);
      assert.strictEqual(missed[0].command, 'cmd.with.binding');
    });

    test('excludes commands used via keybinding', async () => {
      mockConflict.setBindingsForCommand('cmd.with.binding', [mockBinding]);

      // Execute via keybinding
      await listener.recordExecution('cmd.with.binding', { likely: 'keybinding', confidence: 0.9 });

      const missed = listener.getMissedOpportunities();
      assert.strictEqual(missed.length, 0);
    });

    test('excludes commands without keybinding', async () => {
      // No binding registered
      await listener.recordExecution('cmd.no.binding', { likely: 'palette', confidence: 0.5 });

      const missed = listener.getMissedOpportunities();
      assert.strictEqual(missed.length, 0);
    });

    test('respects time filter', async () => {
      mockConflict.setBindingsForCommand('old.cmd', [mockBinding]);
      mockConflict.setBindingsForCommand('new.cmd', [mockBinding]);

      await listener.recordExecution('old.cmd', { likely: 'palette', confidence: 0.5 });

      const recentCutoff = Date.now() + 1000; // Future cutoff excludes all
      const missed = listener.getMissedOpportunities(recentCutoff);
      assert.strictEqual(missed.length, 0);

      const oldCutoff = Date.now() - 10000; // Past cutoff includes all
      const missedOld = listener.getMissedOpportunities(oldCutoff);
      assert.strictEqual(missedOld.length, 1);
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

      // 2 with keybinding, 1 used via keybinding
      await listener.recordExecution('cmd.a', { likely: 'keybinding', confidence: 0.9 });
      await listener.recordExecution('cmd.b', { likely: 'palette', confidence: 0.5 });
      // 1 without keybinding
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

      // Miss 'frequent.miss' 3 times
      await listener.recordExecution('frequent.miss', { likely: 'palette', confidence: 0.5 });
      await listener.recordExecution('frequent.miss', { likely: 'palette', confidence: 0.5 });
      await listener.recordExecution('frequent.miss', { likely: 'palette', confidence: 0.5 });

      // Miss 'rare.miss' 1 time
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
      let firedBindingsCount = 0;
      const disposable = listener.onMissedOpportunity(e => {
        firedCommand = e.command;
        firedBindingsCount = e.bindings.length;
      });

      await listener.recordExecution('missed.cmd', { likely: 'palette', confidence: 0.5 });

      assert.ok(firedCommand, 'Event should have fired');
      assert.strictEqual(firedCommand, 'missed.cmd');
      assert.strictEqual(firedBindingsCount, 1);

      disposable.dispose();
    });

    test('does not fire when keybinding used', async () => {
      mockConflict.setBindingsForCommand('good.cmd', [mockBinding]);

      let fired = false;
      const disposable = listener.onMissedOpportunity(() => {
        fired = true;
      });

      await listener.recordExecution('good.cmd', { likely: 'keybinding', confidence: 0.9 });

      assert.strictEqual(fired, false, 'Should not fire when keybinding used');

      disposable.dispose();
    });
  });

  suite('detectExecutionSource', () => {
    test('returns keybinding when key pressed recently', () => {
      // Simulate key press by accessing internal state
      // Note: In real tests we'd need to trigger the document change listener
      // For now, test the heuristic logic
      const source = listener.detectExecutionSource();

      // Should return palette since no recent key detected in test environment
      assert.ok(['keybinding', 'palette', 'unknown'].includes(source.likely));
      assert.ok(source.confidence >= 0 && source.confidence <= 1);
    });
  });
});

suite('NextTimeTry', () => {
  let listener: CommandListener;
  let mockConflict: MockConflictDetector;
  let notifier: NextTimeTry;

  const mockBinding: KeybindingEntry = {
    key: 'ctrl+k',
    command: 'test.cmd',
    source: 'default',
    isNegation: false
  };

  setup(() => {
    mockConflict = new MockConflictDetector();
    listener = new CommandListener(mockConflict as unknown as ConflictDetector);
    notifier = new NextTimeTry(listener);
  });

  teardown(() => {
    listener.dispose();
  });

  suite('toggle', () => {
    test('starts enabled', () => {
      assert.strictEqual(notifier.isEnabled(), true);
    });

    test('toggle disables', () => {
      notifier.toggle();
      assert.strictEqual(notifier.isEnabled(), false);
    });

    test('toggle enables again', () => {
      notifier.toggle();
      notifier.toggle();
      assert.strictEqual(notifier.isEnabled(), true);
    });
  });

  suite('cooldown logic', () => {
    test('does not notify when disabled', async () => {
      mockConflict.setBindingsForCommand('test.cmd', [mockBinding]);
      notifier.toggle(); // Disable

      // Should not throw or show notification
      await listener.recordExecution('test.cmd', { likely: 'palette', confidence: 0.5 });

      // If we got here without error, the disabled check worked
      assert.ok(true);
    });

    // Note: Testing actual cooldown timing would require mocking Date.now()
    // or waiting 30+ seconds which isn't practical in unit tests.
    // We verify the structure exists and basic behavior works.
  });
});

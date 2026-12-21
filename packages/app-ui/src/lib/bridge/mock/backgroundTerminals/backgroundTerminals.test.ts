import '../testSetup';
import { describe, expect, it, vi } from 'vitest';
import { MockBridgeImpl } from '..';
import { MockAction } from '../actions';
import { MOCK_PRIMARY_THREAD_ID } from '../fixtures/initialState';

describe('Mock · 后台终端', () => {
  it('预览初始展示长命令，Mock 按钮能停止并重新启动同一场景', () => {
    const bridge = new MockBridgeImpl(() => {}, undefined, 'workspace-demo', () => MOCK_PRIMARY_THREAD_ID);
    const tasks = () => bridge.getState().sessions[MOCK_PRIMARY_THREAD_ID].activeBackgroundTasks;
    const toggle = () => bridge.debugTrigger(MockAction.ToggleBackgroundTerminalActivity, 'long');
    const [initial] = tasks();
    expect(initial.output).toContain('background_terminal_scenario_64');
    toggle();
    expect(tasks()).toEqual([]);
    toggle();
    expect(tasks()).toHaveLength(1);
    expect(tasks()[0]).toMatchObject({ command: initial.command, output: initial.output });
    expect(tasks()[0].id).not.toBe(initial.id);
  });

  it('单独停止后台终端后，列表仍保留其他进程，已退出的进程不能再次停止', async () => {
    const publish = vi.fn();
    const bridge = new MockBridgeImpl(publish);
    const threadId = bridge.getState().view.activeSessionId!;
    const params = { threadId, processId: 'terminal-test' };
    bridge.debugTrigger(MockAction.ShowBackgroundTerminals);
    publish.mockClear();

    await expect(bridge.callV2('thread/backgroundTerminals/terminate', params)).resolves.toEqual(
      { terminated: true },
    );
    await expect(
      bridge.callV2('thread/backgroundTerminals/list', { threadId }),
    ).resolves.toMatchObject({ data: [{ processId: 'terminal-shell' }] });
    expect(publish).toHaveBeenCalledTimes(1);

    await expect(bridge.callV2('thread/backgroundTerminals/terminate', params)).resolves.toEqual(
      { terminated: false },
    );
    expect(publish).toHaveBeenCalledTimes(1);
  });

  it('模拟后台终端逐步输出，完成后只移除本次演示进程', async () => {
    vi.useFakeTimers();
    try {
      const bridge = new MockBridgeImpl(() => {});
      const threadId = bridge.getState().view.activeSessionId!;
      const session = () => bridge.getState().sessions[threadId];
      bridge.debugTrigger(MockAction.ShowBackgroundTerminals);
      const existing = session().activeBackgroundTasks;
      const turns = session().turns;

      bridge.debugTrigger(MockAction.ToggleBackgroundTerminalActivity);
      const started = session().activeBackgroundTasks.at(-1)!;
      expect(started).toMatchObject({ command: 'cargo test -p codex-mobile', output: '' });
      await vi.advanceTimersByTimeAsync(1_500);
      expect(session().activeBackgroundTasks.at(-1)).toMatchObject({
        id: started.id,
        output: '   Compiling codex-mobile\n',
      });
      await vi.advanceTimersByTimeAsync(4_500);
      expect(session().activeBackgroundTasks.at(-1)?.output).toContain('test result: ok');
      await vi.runAllTimersAsync();
      expect(session().activeBackgroundTasks).toEqual(existing);
      expect(session().turns).toBe(turns);
    } finally {
      vi.useRealTimers();
    }
  });

  it('后台长命令场景不自动退出，且可独立停止', async () => {
    vi.useFakeTimers();
    try {
      const bridge = new MockBridgeImpl(() => {});
      const threadId = bridge.getState().view.activeSessionId!;
      const tasks = () => bridge.getState().sessions[threadId].activeBackgroundTasks;
      const toggleLong = () =>
        bridge.debugTrigger(MockAction.ToggleBackgroundTerminalActivity, 'long');
      bridge.debugTrigger(MockAction.ToggleBackgroundTerminalActivity);
      toggleLong();
      const [short, long] = tasks();
      expect(long.command.length).toBeGreaterThan(250);
      expect(long.output).toContain('background_terminal_scenario_64');
      toggleLong();
      expect(tasks()).toEqual([short]);
      toggleLong();
      const replacement = tasks().at(-1)!;
      expect(replacement.id).not.toBe(long.id);
      await vi.runAllTimersAsync();
      expect(tasks()).toEqual([replacement]);
      await bridge.threadBackgroundTerminalsTerminate(threadId, replacement.id);
      expect(tasks()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['mock', 'dock'] as const)(
    '后台终端通过 %s 提前停止后，旧进程的日志不会写进新进程',
    async (stop) => {
      vi.useFakeTimers();
      try {
        const bridge = new MockBridgeImpl(() => {});
        const threadId = bridge.getState().view.activeSessionId!;
        const tasks = () => bridge.getState().sessions[threadId].activeBackgroundTasks;
        const start = () => bridge.debugTrigger(MockAction.ToggleBackgroundTerminalActivity);

        start();
        const firstId = tasks()[0].id;
        await vi.advanceTimersByTimeAsync(1_000);
        if (stop === 'mock') start();
        else await bridge.threadBackgroundTerminalsTerminate(threadId, firstId);
        expect(tasks()).toEqual([]);

        start();
        expect(tasks()[0].id).not.toBe(firstId);
        await vi.advanceTimersByTimeAsync(500);
        expect(tasks()[0].output).toBe('');
        await vi.runAllTimersAsync();
        expect(tasks()).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    },
  );
});

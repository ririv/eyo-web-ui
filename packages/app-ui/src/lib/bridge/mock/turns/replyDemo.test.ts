import '../testSetup';
import { describe, expect, it, vi } from 'vitest';
import { MockBridgeImpl } from '..';
import { MockAction } from '../actions';

describe('Mock · 回复与重试场景', () => {
  it.each([
    [MockAction.ReplyInProgress, ['turn/started', 'item/started', 'item/agentMessage/delta']],
    [MockAction.FinalReplyInProgress, ['turn/started', 'item/started', 'item/agentMessage/delta']],
    [MockAction.ServerRetry, ['turn/started', 'error']],
  ] as const)(
    '%s 可以单独启动，重复选择不结束轮次，正常停止不会改写历史',
    async (action, methods) => {
      const notifyV2 = vi.fn();
      const bridge = new MockBridgeImpl(() => {}, notifyV2);
      const threadId = bridge.getState().view.activeSessionId!;
      const session = () => bridge.getState().sessions[threadId];
      const history = session().turns;

      bridge.debugTrigger(action);
      const running = session().turns.at(-1)!;
      expect(session().currentTurnId).toBe(running.id);
      expect(running.status).toBe('inProgress');
      expect(notifyV2.mock.calls.map(([method]) => method)).toEqual(methods);

      bridge.debugTrigger(action);
      expect(notifyV2.mock.calls.map(([method]) => method)).toEqual(methods);
      expect(session().turns.at(-1)).toBe(running);
      await bridge.callV2('turn/interrupt', { threadId, turnId: running.id });

      expect(session().currentTurnId).toBeNull();
      expect(session().turns.slice(0, -1)).toEqual(history);
      expect(session().turns.at(-1)).toMatchObject({ id: running.id, status: 'interrupted' });
      expect(notifyV2).toHaveBeenLastCalledWith('turn/completed', {
        threadId,
        turn: session().turns.at(-1),
      });
    },
  );

  it('最终回复增量保留 final_answer 阶段且轮次仍在运行', () => {
    const notifyV2 = vi.fn();
    const bridge = new MockBridgeImpl(() => {}, notifyV2);
    const threadId = bridge.getState().view.activeSessionId!;
    bridge.debugTrigger(MockAction.FinalReplyInProgress);

    const session = bridge.getState().sessions[threadId];
    const turn = session.turns.at(-1)!;
    const [prompt, reply] = turn.items;
    expect(session.currentTurnId).toBe(turn.id);
    expect(turn.status).toBe('inProgress');
    expect(prompt.type).toBe('userMessage');
    expect(reply).toMatchObject({ type: 'agentMessage', phase: 'final_answer' });
    expect(notifyV2).toHaveBeenNthCalledWith(
      2,
      'item/started',
      expect.objectContaining({
        threadId,
        turnId: turn.id,
        item: { ...reply, text: '' },
      }),
    );
    expect(notifyV2).toHaveBeenLastCalledWith('item/agentMessage/delta', {
      threadId,
      turnId: turn.id,
      itemId: reply.id,
      delta: expect.any(String),
    });
  });

  it.each([MockAction.ReplyInProgress, MockAction.ServerRetry, MockAction.FinalReplyInProgress])(
    '%s 可以通过 Mock 面板停止，保留内容并回到空闲',
    (action) => {
      const notifyV2 = vi.fn();
      const bridge = new MockBridgeImpl(() => {}, notifyV2);
      const threadId = bridge.getState().view.activeSessionId!;
      const session = () => bridge.getState().sessions[threadId];
      const history = session().turns;
      bridge.debugTrigger(action);
      const running = session().turns.at(-1)!;
      notifyV2.mockClear();

      bridge.debugTrigger(MockAction.StopReplyDemo);
      bridge.debugTrigger(MockAction.StopReplyDemo);

      expect(session()).toMatchObject({ currentTurnId: null, agentTurnRunning: false });
      expect(session().turns.slice(0, -1)).toEqual(history);
      const stopped = session().turns.at(-1)!;
      expect(stopped).toMatchObject({
        id: running.id,
        status: 'interrupted',
        items: running.items,
      });
      expect(notifyV2).toHaveBeenCalledExactlyOnceWith('turn/completed', {
        threadId,
        turn: stopped,
      });
    },
  );

  it('停止模拟回复不打断由其他 Mock 场景启动的轮次', () => {
    const notifyV2 = vi.fn();
    const bridge = new MockBridgeImpl(() => {}, notifyV2);
    bridge.debugTrigger(MockAction.ToggleAgentTurn);
    const state = bridge.getState();
    expect(state.sessions[state.view.activeSessionId!].agentTurnRunning).toBe(true);
    notifyV2.mockClear();

    bridge.debugTrigger(MockAction.StopReplyDemo);

    expect(bridge.getState()).toBe(state);
    expect(notifyV2).not.toHaveBeenCalled();
  });

  it('最终回复与重试来回切换，既不清空正文也不增加最终条目', () => {
    const notifyV2 = vi.fn();
    const bridge = new MockBridgeImpl(() => {}, notifyV2);
    const threadId = bridge.getState().view.activeSessionId!;
    const latestTurn = () => bridge.getState().sessions[threadId].turns.at(-1)!;
    bridge.debugTrigger(MockAction.FinalReplyInProgress);
    const started = latestTurn();
    const reply = started.items[1];
    if (reply.type !== 'agentMessage') throw new Error('缺少最终回复');

    bridge.debugTrigger(MockAction.ServerRetry);
    expect(latestTurn()).toBe(started);
    expect(notifyV2).toHaveBeenLastCalledWith(
      'error',
      expect.objectContaining({
        threadId,
        turnId: started.id,
        willRetry: true,
      }),
    );

    bridge.debugTrigger(MockAction.FinalReplyInProgress);
    const resumed = latestTurn();
    expect(resumed).toMatchObject({ id: started.id, status: 'inProgress' });
    expect(resumed.items).toHaveLength(2);
    const delta = notifyV2.mock.calls.at(-1)?.[1].delta;
    expect(delta).toEqual(expect.any(String));
    expect(notifyV2).toHaveBeenLastCalledWith('item/agentMessage/delta', {
      threadId,
      turnId: started.id,
      itemId: reply.id,
      delta,
    });
    expect(resumed.items[1]).toEqual({ ...reply, text: reply.text + delta });
    expect(notifyV2.mock.calls.filter(([method]) => method === 'item/started')).toHaveLength(1);

    bridge.debugTrigger(MockAction.ServerRetry);
    expect(latestTurn()).toBe(resumed);
  });

  it('重试可直接切到同一轮的最终回复，过程输出也可再进入最终回复', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const threadId = bridge.getState().view.activeSessionId!;
    const latestTurn = () => bridge.getState().sessions[threadId].turns.at(-1)!;
    bridge.debugTrigger(MockAction.ServerRetry);
    let turnId = latestTurn().id;
    bridge.debugTrigger(MockAction.FinalReplyInProgress);
    expect(latestTurn()).toMatchObject({
      id: turnId,
      items: [{ type: 'userMessage' }, { type: 'agentMessage', phase: 'final_answer' }],
    });

    await bridge.callV2('turn/interrupt', { threadId, turnId });
    bridge.debugTrigger(MockAction.ReplyInProgress);
    turnId = latestTurn().id;
    bridge.debugTrigger(MockAction.FinalReplyInProgress);
    expect(latestTurn()).toMatchObject({
      id: turnId,
      items: [
        { type: 'userMessage' },
        { type: 'agentMessage', phase: 'partial_answer' },
        { type: 'agentMessage', phase: 'final_answer' },
      ],
    });
  });

  it('两个演示按钮显式切换同一轮，重试不清空正文，点回回复中不会自动结束', async () => {
    vi.useFakeTimers();
    try {
      const notifyV2 = vi.fn();
      const bridge = new MockBridgeImpl(() => {}, notifyV2);
      const threadId = bridge.getState().view.activeSessionId!;
      const latestTurn = () => bridge.getState().sessions[threadId].turns.at(-1)!;
      bridge.debugTrigger(MockAction.ReplyInProgress);

      const firstAttempt = latestTurn();
      const partial = firstAttempt.items[1];
      expect(firstAttempt.status).toBe('inProgress');
      expect(partial).toMatchObject({ type: 'agentMessage', phase: 'partial_answer' });
      expect(notifyV2.mock.calls.map(([method]) => method)).toEqual([
        'turn/started',
        'item/started',
        'item/agentMessage/delta',
      ]);
      expect(notifyV2.mock.calls[2][1]).toMatchObject({
        turnId: firstAttempt.id,
        itemId: partial.id,
      });

      await vi.runAllTimersAsync();
      expect(notifyV2).toHaveBeenCalledTimes(3);
      bridge.debugTrigger(MockAction.ServerRetry);
      expect(notifyV2).toHaveBeenLastCalledWith(
        'error',
        expect.objectContaining({
          threadId,
          turnId: firstAttempt.id,
          willRetry: true,
        }),
      );
      expect(latestTurn()).toEqual(firstAttempt);

      await vi.runAllTimersAsync();
      expect(notifyV2).toHaveBeenCalledTimes(4);
      bridge.debugTrigger(MockAction.ReplyInProgress);
      const resumed = latestTurn();
      const reply = resumed.items[2];
      expect(resumed).toMatchObject({ id: firstAttempt.id, status: 'inProgress' });
      expect(resumed.items).toEqual([...firstAttempt.items, reply]);
      expect(reply).toMatchObject({ type: 'agentMessage', phase: 'partial_answer' });
      expect(reply.id).not.toBe(partial.id);
      expect(notifyV2.mock.calls.slice(4).map(([method]) => method)).toEqual([
        'item/started',
        'item/agentMessage/delta',
      ]);
      expect(notifyV2.mock.calls[5][1]).toMatchObject({
        turnId: firstAttempt.id,
        itemId: reply.id,
      });
      await vi.runAllTimersAsync();
      expect(latestTurn()).toBe(resumed);
      expect(notifyV2).toHaveBeenCalledTimes(6);
    } finally {
      vi.useRealTimers();
    }
  });

  it('重试按钮可以先选，点回复中后在同一轮开始第一次输出', () => {
    const notifyV2 = vi.fn();
    const bridge = new MockBridgeImpl(() => {}, notifyV2);
    const threadId = bridge.getState().view.activeSessionId!;
    const latestTurn = () => bridge.getState().sessions[threadId].turns.at(-1)!;
    bridge.debugTrigger(MockAction.ServerRetry);
    const retrying = latestTurn();
    expect(retrying.items.map(({ type }) => type)).toEqual(['userMessage']);

    bridge.debugTrigger(MockAction.ReplyInProgress);
    expect(latestTurn()).toMatchObject({
      id: retrying.id,
      status: 'inProgress',
      items: [retrying.items[0], { type: 'agentMessage', phase: 'partial_answer' }],
    });
    expect(notifyV2.mock.calls.map(([method]) => method)).toEqual([
      'turn/started',
      'error',
      'item/started',
      'item/agentMessage/delta',
    ]);
  });
});

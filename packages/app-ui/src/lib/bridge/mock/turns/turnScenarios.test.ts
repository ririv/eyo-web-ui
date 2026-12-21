import { useMockBridgeTimers } from '../testSetup';
import { describe, expect, it, vi } from 'vitest';
import { ChatRenderItemType, conversationFlowSections } from '@ririv/agent-ui';
import type { AppServerThreadItem, AppServerThreadStartResponse, AppServerTurnStartResponse } from '@ririv/codex-api';
import { toProtocolTurnStart } from '@ririv/codex-api-adapter';
import type { ThreadModelContext } from '$lib/appServer/api/thread';
import { BackendReplyLostError } from '$lib/appServer/runtime/pending';
import { MockBridgeImpl } from '..';
import { MockAction } from '../actions';
import { mockRenderItems } from '../fixtures';
import { subagentStatus } from '$lib/subagents/subagentStatus';
import { MOCK_CONVERSATION_RELAY_METHOD } from './conversationRelay';

describe('Mock · 计划模式', () => {
  useMockBridgeTimers();

  it('聊天入口进入计划模式只生成方案，下一次普通发送显式退出', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const threadId = bridge.getState().view.activeSessionId!;
    const read = () => bridge.callV2<ThreadModelContext>('ext/thread/modelContext', { threadId });
    const input = [{ type: 'text' as const, text: '安排步骤' }];
    const send = async (mode: 'plan' | 'chat') => bridge.callV2<AppServerTurnStartResponse>(
      'turn/start', toProtocolTurnStart({ threadId, input, mode }, (await read()).collaborationMode),
    );
    await send('plan');
    await vi.advanceTimersByTimeAsync(180);
    const planned = bridge.getState().sessions[threadId].turns.at(-1)!;
    expect(planned.status).toBe('completed');
    expect(planned.items.map((item) => item.type)).toEqual(['userMessage', 'plan']);
    expect((await read()).collaborationMode.mode).toBe('plan');
    await send('chat');
    expect((await read()).collaborationMode.mode).toBe('default');
    expect(bridge.getState().sessions[threadId].turns.at(-1)?.status).toBe('inProgress');
  });
});

describe('Mock · 轮次与消息演示', () => {
  describe('发送回执顺序', () => {
    useMockBridgeTimers();

    const input = [{ type: 'text', text: '核对发送', text_elements: [] }];
    const clientUserMessageId = 'original-message';

    it('丢失回执后，流式输出及轮次完成都保留原消息 ID', async () => {
      const bridge = new MockBridgeImpl(() => {});
      const { threadId } = await bridge.callV2<{ threadId: string }>('i-mock/composer/prepare-failure', {
        failure: 'lost-send-reply',
      });

      await expect(bridge.callV2('turn/start', { threadId, input, clientUserMessageId }))
        .rejects.toBeInstanceOf(BackendReplyLostError);
      const readMatchingMessages = async () => {
        const history = await bridge.callV2<{ data: Array<{ items: AppServerThreadItem[] }> }>(
          'thread/turns/list', { threadId, cursor: null, sortDirection: 'desc', itemsView: 'full' },
        );
        return history.data.flatMap((turn) => turn.items).filter(
          (item) => item.type === 'userMessage' && item.clientId === clientUserMessageId,
        );
      };

      expect(await readMatchingMessages()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(800);
      expect(bridge.getState().sessions[threadId].turns.at(-1)?.status).toBe('inProgress');
      expect(await readMatchingMessages()).toHaveLength(1);
      await vi.runAllTimersAsync();
      expect(bridge.getState().sessions[threadId].turns.at(-1)?.status).toBe('completed');
      expect(await readMatchingMessages()).toHaveLength(1);
    });

    it('完成通知比开始回执先到', async () => {
      const notify = vi.fn();
      const bridge = new MockBridgeImpl(() => {}, notify);
      const { threadId } = await bridge.callV2<{ threadId: string }>('i-mock/composer/prepare-failure', {
        failure: 'late-start-reply',
      });
      const { turn } = await bridge.callV2<AppServerTurnStartResponse>(
        'turn/start', { threadId, input, clientUserMessageId },
      );
      expect(turn.status).toBe('inProgress');
      expect(notify).toHaveBeenCalledWith('turn/completed', {
        threadId, turn: expect.objectContaining({ id: turn.id, status: 'completed' }),
      });
      expect(bridge.getState().sessions[threadId].agentTurnRunning).toBe(false);
    });
  });

  it('子代理状态一览同时包含运行、等待、完成、失败和中断', () => {
    const bridge = new MockBridgeImpl(() => {});
    bridge.debugTrigger(MockAction.CollabToolCall, 'mixedStates');
    const { sessions } = bridge.getState();
    const statuses = ['running', 'completed', 'waiting', 'failed', 'interrupted'];
    expect(statuses.map((_, index) => subagentStatus(sessions[`agent-thread-${index + 1}`]!))).toEqual(statuses);
  });

  it('失败子代理的 Mock 不依赖用户消息或成功正文即可展示任务和错误', () => {
    const bridge = new MockBridgeImpl(() => {});
    bridge.debugTrigger(MockAction.CollabToolCall, 'mixedStates');
    const child = bridge.getState().sessions['agent-thread-4']!;
    expect(mockRenderItems(child).map((item) => item.type)).toEqual([
      ChatRenderItemType.ParentAgentTask,
      ChatRenderItemType.TurnFailure,
    ]);
  });

  it('上下文用量 Mock 只更新指定会话，并在重新加载时重放', async () => {
    const notifyV2 = vi.fn();
    const bridge = new MockBridgeImpl(() => {}, notifyV2);
    const { sessions, view } = bridge.getState();
    const threadId = view.activeSessionId!;
    const previous = sessions[threadId];
    const turnId = previous.turns.at(-1)!.id;

    for (const [preset, totalTokens] of [
      ['warning', 104_800],
      ['critical', 116_400],
      ['normal', 96_000],
    ] as const) {
      bridge.debugTrigger(MockAction.ContextUsage, { threadId, preset });
      const current = bridge.getState();
      const tokenUsage = current.sessions[threadId].tokenUsage;
      expect(tokenUsage?.last.totalTokens).toBe(totalTokens);
      expect(tokenUsage?.total).toEqual(previous.tokenUsage?.total);
      expect(current.sessions).toEqual({ ...sessions, [threadId]: { ...previous, tokenUsage } });
      expect(notifyV2).toHaveBeenLastCalledWith('thread/tokenUsage/updated', {
        threadId,
        turnId,
        tokenUsage,
      });
    }

    bridge.debugTrigger(MockAction.ContextUsage, { threadId, preset: 'critical' });
    notifyV2.mockClear();
    await bridge.callV2('thread/turns/list', {
      threadId,
      cursor: null,
      limit: null,
      sortDirection: 'desc',
      itemsView: 'full',
    });
    expect(notifyV2).toHaveBeenCalledWith(
      'thread/tokenUsage/updated',
      expect.objectContaining({
        threadId,
        turnId,
        tokenUsage: expect.objectContaining({
          last: expect.objectContaining({ totalTokens: 116_400 }),
        }),
      }),
    );
  });

  it('高对比条纹只通过独立 Mock 场景追加到当前会话正文', () => {
    const bridge = new MockBridgeImpl(() => {});
    const threadId = bridge.getState().view.activeSessionId!;
    const items = () => mockRenderItems(bridge.getState().sessions[threadId]);
    const before = items();
    expect(before).not.toContainEqual(
      expect.objectContaining({
        type: ChatRenderItemType.AgentMessage,
        data: expect.objectContaining({ content: expect.stringContaining('contrast-stripes.svg') }),
      }),
    );

    bridge.debugTrigger(MockAction.HighContrastBackground);

    expect(items()).toHaveLength(before.length + 1);
    expect(items().findLast((item) => item.type === ChatRenderItemType.AgentMessage)).toMatchObject(
      {
        type: ChatRenderItemType.AgentMessage,
        data: {
          content: expect.stringMatching(/^!\[.+\]\(.+\/contrast-stripes\.svg\)$/),
          phase: 'final_answer',
          isStreaming: false,
        },
      },
    );
  });

  describe('计时场景', () => {
    useMockBridgeTimers();

    it('继续后立刻停止只结束新空轮次，旧正文和后续定时输出互不影响', async () => {
      const bridge = new MockBridgeImpl(() => {});
      const threadId = bridge.getState().view.activeSessionId!;
      const previous = bridge.getState().sessions[threadId].turns;
      const { turn } = await bridge.callV2<AppServerTurnStartResponse>('turn/start', { threadId, input: [] });
      expect(bridge.getState().sessions[threadId].turns).toEqual([...previous, turn]);
      await bridge.callV2('turn/interrupt', { threadId, turnId: turn.id });
      await vi.runAllTimersAsync();
      const session = bridge.getState().sessions[threadId];
      expect(session.agentTurnRunning).toBe(false);
      expect(session.turns.slice(0, -1)).toEqual(previous);
      expect(session.turns.at(-1)).toMatchObject({ id: turn.id, status: 'interrupted', items: [] });
    });

    it.each([
      [MockAction.ParallelToolCallsOneBatch, 3],
      [MockAction.ParallelToolCallsTwoBatches, 2],
    ] as const)('并行工具场景 %s 按预期批次发布三条工具', async (action, firstBatchSize) => {
      const notify = vi.fn<(method: string, params: Record<string, unknown>) => void>();
      const bridge = new MockBridgeImpl(() => {}, notify);
      const threadId = bridge.getState().view.activeSessionId!;
      const notifiedItems = (method: string) => notify.mock.calls
        .filter(([name]) => name === method)
        .map(([, params]) => params.item as AppServerThreadItem);
      const starts = () => notifiedItems('item/started');

      bridge.debugTrigger(action);
      await vi.advanceTimersByTimeAsync(120);
      expect(starts()).toHaveLength(firstBatchSize);

      await vi.advanceTimersByTimeAsync(379);
      expect(starts()).toHaveLength(firstBatchSize);
      await vi.advanceTimersByTimeAsync(1);
      expect(starts().map(({ type }) => type)).toEqual([
        'mcpToolCall', 'webSearch', 'fileChange',
      ]);

      await vi.advanceTimersByTimeAsync(1_320);
      const completed = notifiedItems('item/completed');
      expect(completed).toHaveLength(3);
      expect(new Map(completed.map(({ id, type }) => [id, type])))
        .toEqual(new Map(starts().map(({ id, type }) => [id, type])));
      expect(bridge.getState().sessions[threadId].agentTurnRunning).toBe(false);
    });

    it('跨会话答复写入两个会话，保留当前会话选择', async () => {
      const notify = vi.fn();
      const bridge = new MockBridgeImpl(() => {}, notify);
      const source = bridge.getState().view.activeSessionId!;
      const target = 'old-thread';
      const history = bridge.getState().sessions[target].turns.map(({ id }) => id);
      const pending = bridge.callV2(MOCK_CONVERSATION_RELAY_METHOD);
      expect(notify).toHaveBeenCalledWith('item/started', expect.objectContaining({
        threadId: source,
        item: expect.objectContaining({ tool: 'send_message_to_thread', status: 'inProgress' }),
      }));
      await vi.advanceTimersByTimeAsync(350);
      await pending;

      const { view, sessions } = bridge.getState();
      expect(view.activeSessionId).toBe(source);
      const sourceTurn = sessions[source].turns.at(-1)!;
      const targetTurn = sessions[target].turns.at(-1)!;
      expect(sourceTurn.status).toBe('completed');
      expect(targetTurn).toMatchObject({ rootTurnId: sourceTurn.id, status: 'completed' });
      expect(targetTurn.id).not.toBe(sourceTurn.id);
      expect(sessions[target].turns.map(({ id }) => id)).toEqual([...history, targetTurn.id]);
      expect(sourceTurn.items).toContainEqual(expect.objectContaining({
        type: 'userMessage',
        content: [expect.objectContaining({
          type: 'text',
          text: expect.not.stringContaining('://threads/'),
        })],
      }));
      const relay = sourceTurn.items.find((item) => item.type === 'clientToolCall'
        && item.tool === 'send_message_to_thread');
      if (relay?.type !== 'clientToolCall') throw new Error('缺少跨会话工具记录');
      expect(relay.success).toBe(true);
      const output = relay.contentItems?.[0];
      if (output?.type !== 'inputText') throw new Error('发送工具应返回文本答复');
      expect(JSON.parse(output.text)).toEqual({ threadId: target, reply: expect.any(String) });
      expect(targetTurn.items.map((item) => item.type)).toEqual(['functionCallOutput', 'agentMessage']);
      expect(conversationFlowSections(mockRenderItems(sessions[target])).at(-1)).toMatchObject({
        key: `turn:${targetTurn.id}`,
        origin: { type: 'conversation', item: { data: { fromThreadId: source } } },
        agentTurn: { entries: [{ item: { type: ChatRenderItemType.AgentMessage } }] },
      });
      expect(notify).toHaveBeenCalledWith('item/completed', expect.objectContaining({
        threadId: source, turnId: sourceTurn.id,
        item: expect.objectContaining({ tool: 'send_message_to_thread', success: true }),
      }));
    });

    it('摘要翻滚在同一思考事件演示多段，重复点击只重播一条 Mock', async () => {
      const bridge = new MockBridgeImpl(() => {});
      const id = bridge.getState().view.activeSessionId!;
      const session = () => bridge.getState().sessions[id];
      const before = session();
      const reasoning = () => {
        const item = mockRenderItems(session()).find(
          (entry) =>
            entry.type === ChatRenderItemType.Reasoning &&
            entry.data.id.startsWith('mock-reasoning-summary-roll-'),
        );
        if (item?.type !== ChatRenderItemType.Reasoning) throw new Error('缺少摘要预览');
        return item.data;
      };

      bridge.debugTrigger(MockAction.ReasoningSummaryRoll);
      const itemId = reasoning().id;
      expect(reasoning()).toMatchObject({
        summary: ['阅读任务要求'],
        content: '',
        isStreaming: true,
      });
      await vi.advanceTimersByTimeAsync(900);
      expect(reasoning()).toMatchObject({ id: itemId, summary: ['阅读任务要求，确认验收条件'] });
      await vi.advanceTimersByTimeAsync(900);
      expect(reasoning()).toMatchObject({
        id: itemId,
        summary: ['阅读任务要求，确认验收条件', '核对代码里的状态切换'],
      });

      bridge.debugTrigger(MockAction.ReasoningSummaryRoll);
      expect(reasoning().id).not.toBe(itemId);
      expect(session().turns).toHaveLength(before.turns.length + 1);
      expect(session().itemOverlays[itemId]).toBeUndefined();
      await vi.runAllTimersAsync();

      expect(reasoning()).toMatchObject({
        summary: ['阅读任务要求，确认验收条件', '核对代码里的状态切换', '整理验证结果'],
        isStreaming: false,
        timing: { type: 'finished', durationMs: 3_850 },
      });
      expect(session().agentTurnRunning).toBe(before.agentTurnRunning);
      expect(session().currentTurnId).toBe(before.currentTurnId);
    });

    it('补丁模拟替换完整快照，切换会话后仍在原会话完成', async () => {
      const bridge = new MockBridgeImpl(() => {});
      const threadId = bridge.getState().view.activeSessionId!;
      bridge.debugTrigger(MockAction.StreamFilePatch);
      const turnId = bridge.getState().sessions[threadId].currentTurnId;
      const turn = () =>
        bridge.getState().sessions[threadId].turns.find((item) => item.id === turnId)!;

      expect(turn().items[0]).toMatchObject({ type: 'fileChange', changes: [] });
      await vi.advanceTimersByTimeAsync(700);
      expect(turn().items[0]).toMatchObject({
        changes: [{ path: 'example.py', diff: 'print("First draft")' }],
      });

      await bridge.createNewSession();
      const otherId = bridge.getState().view.activeSessionId!;
      await vi.advanceTimersByTimeAsync(700);
      expect(turn().items[0]).toMatchObject({
        changes: [{ path: 'example.py', diff: 'print("Ready")' }, { path: 'test_example.py' }],
      });
      expect(bridge.getState().sessions[otherId].turns).toEqual([]);

      await vi.advanceTimersByTimeAsync(700);
      expect(turn()).toMatchObject({ status: 'completed', items: [{ status: 'completed' }] });
      expect(bridge.getState().sessions[threadId]).toMatchObject({
        agentTurnRunning: false,
        currentTurnId: null,
        currentTurnStartedAtMs: null,
      });
      expect(bridge.getState().view.activeSessionId).toBe(otherId);
      expect(bridge.getState().sessions[otherId].turns).toEqual([]);
    });

    it('创建新会话后发送首条消息并进入完整模拟流程', async () => {
      const states: ReturnType<MockBridgeImpl['getState']>[] = [];
      const bridge = new MockBridgeImpl((state) => states.push(state));

      const started = await bridge.callV2<AppServerThreadStartResponse>('thread/start', {
        cwd: '/mock/project',
        historyMode: 'paginated',
      });
      const threadId = started.thread.id;

      expect(started.thread.status).toEqual({ type: 'idle' });
      expect(started.thread.cwd).toBe('/mock/project');
      expect(bridge.getState().view.activeSessionId).toBe(threadId);
      expect(bridge.getState().sessions[threadId]).toBeDefined();

      const turn = await bridge.callV2<AppServerTurnStartResponse>('turn/start', {
        threadId,
        clientUserMessageId: 'client-message-1',
        input: [{ type: 'text', text: '帮我检查首页发送链路', text_elements: [] }],
      });
      const runningSession = bridge.getState().sessions[threadId];

      expect(turn.turn.status).toBe('inProgress');
      expect(turn.turn.items).toEqual([
        expect.objectContaining({
          type: 'userMessage',
          clientId: 'client-message-1',
          content: [expect.objectContaining({ type: 'text', text: '帮我检查首页发送链路' })],
        }),
      ]);
      expect(runningSession.sessionItem.title).toBe('帮我检查首页发送链路');
      expect(runningSession.agentTurnRunning).toBe(true);
      expect(runningSession.currentTurnId).toBe(turn.turn.id);
      expect(mockRenderItems(runningSession)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'user_message',
            data: expect.objectContaining({ content: '帮我检查首页发送链路' }),
          }),
        ]),
      );

      await vi.runAllTimersAsync();

      const completedSession = bridge.getState().sessions[threadId];
      expect(completedSession.agentTurnRunning).toBe(false);
      expect(mockRenderItems(completedSession)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ type: 'reasoning' }),
          expect.objectContaining({ type: 'exec' }),
          expect.objectContaining({
            type: 'agent_message',
            data: expect.objectContaining({ isStreaming: false }),
          }),
        ]),
      );
      expect(states.length).toBeGreaterThan(5);

      await bridge.callV2('thread/revert', {
        threadId,
        beforeTurnId: turn.turn.id,
      });
      expect(bridge.getState().view.activeSessionId).toBe(threadId);
      expect(bridge.getState().sessions[threadId].turns).toEqual([]);
    });
  });
});

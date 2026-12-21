import { useMockBridgeTimers } from '../testSetup';
import { describe, expect, it } from 'vitest';
import { MockBridgeImpl } from '..';
import { sharedMessageStore } from '../../../stores/sharedMessageStore.svelte';
import { MockAction } from '../actions';

describe('Mock · 交互审批和恢复', () => {
  it.each([
    [MockAction.UserInput, 3],
    [MockAction.ShortUserInput, 1],
  ] as const)('%s 从同一个交互入口发出 %i 个问题', (action, count) => {
    const bridge = new MockBridgeImpl(() => {});
    bridge.debugTrigger(action);
    const threadId = bridge.getState().view.activeSessionId!;
    const session = () => bridge.getState().sessions[threadId];
    const request = session().pendingInteractions.at(-1);
    if (request?.type !== 'userInput') throw new Error('缺少待回答的询问');
    expect(request.value.questions).toHaveLength(count);
  });

  it('简短询问选一项即可结束，时间线回显所选答案', () => {
    const bridge = new MockBridgeImpl(() => {});
    bridge.debugTrigger(MockAction.ShortUserInput);
    const threadId = bridge.getState().view.activeSessionId!;
    const session = () => bridge.getState().sessions[threadId];
    const request = session().pendingInteractions.at(-1);
    if (request?.type !== 'userInput') throw new Error('缺少待回答的询问');
    const { id, questions: [question] } = request.value;
    expect(question.options).toHaveLength(2);
    const answer = question.options![1].label;
    bridge.respondUserInput(threadId, id, JSON.stringify({ answers: {
      [question.id]: { answers: [answer] },
    } }), 'answered');
    expect(session().pendingInteractions).toHaveLength(0);
    expect(session().runtimeRenderEvents).toContainEqual(expect.objectContaining({
      data: expect.objectContaining({ id, state: { type: 'answered', answers: { [question.id]: [answer] } } }),
    }));
  });

  it.each([
    ['accept', 'Allow once'],
    ['network:deny:example.com', 'Block example.com in future'],
    ['decline', 'Deny'],
  ])('网络审批 Mock 精确展示 %s 的选择结果', (actionId, label) => {
    const bridge = new MockBridgeImpl(() => {});
    bridge.debugTrigger(MockAction.NetworkApproval);
    const threadId = bridge.getState().view.activeSessionId!;
    const request = bridge.getState().sessions[threadId].pendingInteractions.at(-1)!;
    if (request.type !== 'approval') throw new Error('Missing approval');
    expect(request.value.networkHost).toBe('example.com');
    expect(bridge.getState().sessions[threadId].agentTurnRunning).toBe(true);
    bridge.approveCommand(threadId, request.value.id, request.value.kind, actionId);
    expect(sharedMessageStore.info).toHaveBeenLastCalledWith(
      `Mock response: ${label} (no real action performed)`,
    );
    expect(bridge.getState().sessions[threadId].pendingInteractions).toHaveLength(0);
  });

  it('环境审批 Mock 按顺序覆盖本机、未报告与未知名称', () => {
    const bridge = new MockBridgeImpl(() => {});
    bridge.debugTrigger(MockAction.ApprovalQueue);
    const threadId = bridge.getState().view.activeSessionId!;
    expect(bridge.getState().sessions[threadId].pendingInteractions).toMatchObject([
      { type: 'approval', value: { environment: { type: 'identified', environmentId: 'local' } } },
      { type: 'approval', value: { environment: { type: 'unreported' } } },
      {
        type: 'approval',
        value: { environment: { type: 'identified', environmentId: 'mock:unregistered' } },
      },
    ]);
  });

  it('审批队列 Mock 回复当前卡片并保留下一张供原位切换', () => {
    const bridge = new MockBridgeImpl(() => {});
    bridge.debugTrigger(MockAction.ApprovalQueue);
    const threadId = bridge.getState().view.activeSessionId!;
    const previous = bridge.getState().sessions[threadId].pendingInteractions;
    const first = previous[0];
    if (first?.type !== 'approval') throw new Error('缺少审批');
    bridge.approveCommand(threadId, first.value.id, first.value.kind, 'accept');
    expect(sharedMessageStore.info).toHaveBeenLastCalledWith(
      'Mock response: Allow execution (no real action performed)',
    );
    expect(bridge.getState().sessions[threadId].pendingInteractions).toEqual(previous.slice(1));
  });

  describe('计时场景', () => {
    useMockBridgeTimers();

    it('恢复接口只返回指定会话的待处理问题，结束后不再返回', async () => {
      const bridge = new MockBridgeImpl(() => {});
      bridge.debugTrigger(MockAction.UserInput);
      const threadId = bridge.getState().view.activeSessionId!;
      const result = await bridge.callV2<{ requests: unknown[] }>('ext/interaction/restore', {
        threadIds: [threadId],
      });
      const previewTurn = bridge.getState().sessions[threadId].turns.at(-1);
      expect(result.requests).toMatchObject([
        { method: 'item/tool/requestUserInput', params: { threadId, turnId: previewTurn?.id } },
      ]);
      expect(await bridge.callV2('ext/interaction/restore', { threadIds: ['other'] })).toEqual({
        requests: [],
        hostRequests: [],
        executionBindings: [],
      });
      bridge.debugTrigger(MockAction.ResolveCurrentInteraction);
      expect(await bridge.callV2('ext/interaction/restore', { threadIds: [threadId] })).toEqual({
        requests: [],
        hostRequests: [],
        executionBindings: [],
      });
    });

    it('启动时恢复内置待答会话，沿用问题原来的轮次', async () => {
      const bridge = new MockBridgeImpl(() => {});
      const { sessions } = bridge.getState();
      const threadId = 'mock-pending-thread-id';
      const turnId = sessions[threadId].turns[0].id;
      await expect(
        bridge.callV2('ext/interaction/restore', { threadIds: Object.keys(sessions) }),
      ).resolves.toMatchObject({
        requests: [
          {
            method: 'item/tool/requestUserInput',
            params: { threadId, turnId, itemId: 'mock-pending-input-1' },
          },
        ],
      });
    });

    it('请求核对保留当前交互，在宿主结束后返回失效引用', async () => {
      const bridge = new MockBridgeImpl(() => {});
      bridge.debugTrigger(MockAction.UserInput);
      const threadId = bridge.getState().view.activeSessionId!;
      const requestId = (bridge
        .getState()
        .sessions[threadId].pendingInteractions.find((entry) => entry.type === 'userInput')
        ?.value ?? null)!.id;
      const params = { requests: [{ threadId, requestId }] };
      expect(await bridge.callV2('ext/interaction/check', params)).toEqual({ resolved: [] });
      bridge.debugTrigger(MockAction.ResolveCurrentInteraction);
      expect(await bridge.callV2('ext/interaction/check', params)).toEqual({
        resolved: params.requests,
      });
    });

    it('额外权限场景可恢复原始权限请求，模拟答复后不再返回', async () => {
      const bridge = new MockBridgeImpl(() => {});
      bridge.debugTrigger(MockAction.AdditionalPermissionsApproval);
      const threadId = bridge.getState().view.activeSessionId!;
      const entry = bridge.getState().sessions[threadId].pendingInteractions[0];
      if (entry.type !== 'approval') throw new Error('应有待处理审批');
      const requestId = entry.value.id;
      const restore = () => bridge.callV2('ext/interaction/restore', { threadIds: [threadId] });
      expect(await restore()).toMatchObject({
        requests: [
          {
            id: requestId,
            method: 'item/permissions/requestApproval',
            params: {
              itemId: requestId,
              threadId,
              permissions: { network: { enabled: true }, fileSystem: null },
            },
          },
        ],
      });
      bridge.approveCommand(threadId, requestId, 'permissions', 'turn');
      expect(await restore()).toEqual({ requests: [], hostRequests: [], executionBindings: [] });
    });

    it('混合权限 Mock 恢复联网、两个读取路径和一个写入路径', async () => {
      const bridge = new MockBridgeImpl(() => {});
      bridge.debugTrigger(MockAction.MixedAdditionalPermissionsApproval);
      const threadId = bridge.getState().view.activeSessionId!;
      expect(bridge.getState().sessions[threadId].pendingInteractions).toMatchObject([
        {
          type: 'approval',
          value: {
            permissionRules: [
              { type: 'network', enabled: true },
              { type: 'fileSystem', access: 'read', target: '/workspace/reference' },
              { type: 'fileSystem', access: 'read', target: '/workspace/data' },
              { type: 'fileSystem', access: 'write', target: '/workspace/output' },
            ],
          },
        },
      ]);
      expect(
        await bridge.callV2('ext/interaction/restore', { threadIds: [threadId] }),
      ).toMatchObject({
        requests: [
          {
            method: 'item/permissions/requestApproval',
            params: {
              permissions: {
                network: { enabled: true },
                fileSystem: {
                  entries: [
                    { access: 'read', path: { path: '/workspace/reference' } },
                    { access: 'read', path: { path: '/workspace/data' } },
                    { access: 'write', path: { path: '/workspace/output' } },
                  ],
                },
              },
            },
          },
        ],
      });
    });

    it('服务端结束当前可见请求，不伪造答案，不清除其它卡片', () => {
      const bridge = new MockBridgeImpl(() => {});
      const id = bridge.getState().view.activeSessionId!;
      const session = () => bridge.getState().sessions[id];
      bridge.debugTrigger(MockAction.PendingApproval);
      bridge.debugTrigger(MockAction.Elicitation);
      bridge.debugTrigger(MockAction.UserInput);
      bridge.debugTrigger(MockAction.DisconnectInteractionResponse);
      expect(session().pendingInteractions.map((entry) => entry.type)).toEqual([
        'approval',
        'elicitation',
        'userInput',
      ]);
      bridge.debugTrigger(MockAction.ResolveCurrentInteraction);
      expect(session().pendingInteractions.map((entry) => entry.type)).toEqual([
        'elicitation',
        'userInput',
      ]);
      expect(session().runtimeRenderEvents.at(-1)).toMatchObject({
        data: { state: { type: 'pending' } },
      });
      bridge.debugTrigger(MockAction.ResolveCurrentInteraction);
      expect(session().pendingInteractions.map((entry) => entry.type)).toEqual(['userInput']);
      bridge.debugTrigger(MockAction.ResolveCurrentInteraction);
      expect(session().pendingInteractions).toEqual([]);
      expect(session().runtimeRenderEvents.at(-1)).toMatchObject({
        data: { state: { type: 'resolved' } },
      });
      expect(() => bridge.debugTrigger(MockAction.ResolveCurrentInteraction)).not.toThrow();
    });

    it('原生问答预览插到 Mock 队首，保留其它待办', () => {
      const bridge = new MockBridgeImpl(() => {});
      const id = bridge.getState().view.activeSessionId!;
      const queue = () => bridge.getState().sessions[id].pendingInteractions;
      bridge.debugTrigger(MockAction.PendingApproval);
      const approval = queue()[0];
      bridge.debugTrigger(MockAction.UserInput, { placement: 'next' });
      expect(queue().map((entry) => entry.type)).toEqual(['userInput', 'approval']);
      expect(queue()[1]).toEqual(approval);
    });

    it('原生 MCP 表单预览可立即显示，保留其它 Mock 待办', () => {
      const bridge = new MockBridgeImpl(() => {});
      const threadId = bridge.getState().view.activeSessionId!;
      const queue = () => bridge.getState().sessions[threadId].pendingInteractions;
      bridge.debugTrigger(MockAction.PendingApproval);
      const approval = queue()[0];
      bridge.debugTrigger(MockAction.Elicitation, { placement: 'next' });
      const form = queue()[0];
      expect(form).toMatchObject({
        type: 'elicitation',
        value: {
          serverName: 'Demo Docs',
          mode: 'form',
          schema: {
            type: 'object',
            properties: {
              filename: { type: 'string' },
              format: { type: 'string', enum: ['Markdown', 'PDF'] },
              copies: { type: 'integer' },
            },
            required: ['filename', 'format', 'copies'],
          },
        },
      });
      if (form.type !== 'elicitation') throw new Error('预期 MCP 表单');
      bridge.resolveElicitation(threadId, form.value.requestId, 'decline');
      expect(queue()).toEqual([approval]);
    });

    it.each(
      (['approval', 'input', 'elicitation'] as const).flatMap((type) =>
        (['failNext', 'disconnected'] as const).map((mode) => ({ type, mode })),
      ),
    )('$type 在 $mode 下保留请求，恢复后手动提交', ({ type, mode }) => {
      const bridge = new MockBridgeImpl(() => {});
      const threadId = bridge.getState().view.activeSessionId!;
      const action =
        type === 'approval'
          ? MockAction.PendingApproval
          : type === 'input'
            ? MockAction.UserInput
            : MockAction.Elicitation;
      bridge.debugTrigger(action);
      const session = () => bridge.getState().sessions[threadId];
      const pending = () =>
        type === 'approval'
          ? (session().pendingInteractions.find((entry) => entry.type === 'approval')?.value ??
            null)
          : type === 'input'
            ? (session().pendingInteractions.find((entry) => entry.type === 'userInput')?.value ??
              null)
            : (session().pendingInteractions.find((entry) => entry.type === 'elicitation')?.value ??
              null);
      const original = pending();
      expect(original).toBeTruthy();
      const send = () => {
        if (type === 'approval')
          bridge.approveCommand(
            threadId,
            (session().pendingInteractions.find((entry) => entry.type === 'approval')?.value ??
              null)!.id,
            (session().pendingInteractions.find((entry) => entry.type === 'approval')?.value ??
              null)!.kind,
          );
        else if (type === 'input')
          bridge.respondUserInput(
            threadId,
            (session().pendingInteractions.find((entry) => entry.type === 'userInput')?.value ??
              null)!.id,
            '{"answers":{}}',
            'answered',
          );
        else
          bridge.resolveElicitation(
            threadId,
            (session().pendingInteractions.find((entry) => entry.type === 'elicitation')?.value ??
              null)!.requestId,
            'accept',
          );
      };
      bridge.debugTrigger(
        mode === 'failNext'
          ? MockAction.FailNextInteractionResponse
          : MockAction.DisconnectInteractionResponse,
      );
      expect(send).toThrow();
      expect(pending()).toEqual(original);
      if (mode === 'disconnected') {
        expect(send).toThrow();
        bridge.debugTrigger(MockAction.ReconnectInteractionResponse);
        expect(pending()).toEqual(original);
      }
      expect(send).not.toThrow();
      expect(pending()).toBeNull();
    });
  });
});

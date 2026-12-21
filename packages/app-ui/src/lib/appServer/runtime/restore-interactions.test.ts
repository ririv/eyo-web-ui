import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JsonRpcRequest } from '@ririv/codex-api/jsonrpc';
import { ApprovalKind } from '@ririv/agent-ui';
import { rootClient, setRootClient, resolveUserInputRequest, type BridgeRuntimeClient } from './root-client';
import {
  pendingApprovals,
  pendingUserInputs,
  pendingElicitations,
  pendingKey,
  approvalResponse,
  respondPendingApproval,
  respondPendingUserInput,
} from './pending';
import { restorePendingInteractions } from './restore-interactions';
import { resolveServerInteraction } from './resolved-interactions';
import { handleServerRequest } from './server-requests';
import { renderItemsFromSession } from './session-turns';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';

afterEach(() => {
  setRootClient(null);
  pendingApprovals.clear();
  pendingUserInputs.clear();
  pendingElicitations.clear();
});

function setup() {
  let state = createInitialMockState().sessions;
  const threadId = 'mock-running-thread-id';
  const turnId = state[threadId].turns[0].id;
  const replaceState = vi.fn((next) => {
    state = next;
  });
  setRootClient({ getSessionSnapshot: () => state, replaceState } as unknown as BridgeRuntimeClient);
  const request: JsonRpcRequest = {
    jsonrpc: '2.0',
    id: 'request-id',
    method: 'item/tool/requestUserInput',
    params: {
      threadId,
      turnId,
      itemId: 'input',
      questions: [{ id: 'q', header: '选择', question: '继续吗？' }],
    },
  };
  return { threadId, turnId, request, replaceState, session: () => state[threadId] };
}

it('旧轮问答晚到时仍在原回复之前，手动作答只更新原记录', () => {
  const { threadId, request, session } = setup();
  const first = session().turns[0];
  const final = {
    type: 'agentMessage',
    id: 'first-final',
    phase: 'final_answer',
    text: '第一轮已完成',
    moderation: null,
    memoryCitation: null,
    delivery: null,
    questions: null,
  } as const;
  session().turns = [
    { ...first, status: 'completed', items: [...first.items, final] },
    { ...first, id: 'newer-turn', items: [{ ...final, id: 'newer-final', text: '下一轮已完成' }] },
  ];
  const trailingIds = () => renderItemsFromSession(session()).slice(-3).map((item) => item.data.id);
  handleServerRequest(request, vi.fn());
  expect(session().pendingInteractions[0]).toMatchObject({
    type: 'userInput',
    value: { id: 'input' },
  });
  expect(trailingIds()).toEqual(['input', 'first-final', 'newer-final']);

  const send = vi.fn();
  respondPendingUserInput(threadId, 'input', send);
  resolveUserInputRequest(threadId, 'input', 'answered', { q: ['继续'] });

  expect(send).toHaveBeenCalledWith(request.id);
  expect(session().pendingInteractions).toEqual([]);
  expect(trailingIds()).toEqual(['input', 'first-final', 'newer-final']);
  expect(renderItemsFromSession(session()).at(-3)).toMatchObject({
    data: { state: { type: 'answered', answers: { q: ['继续'] } } },
  });
});

it('缺少有效轮次的询问返回协议错误，不添加待办', () => {
  const { request, session } = setup();
  const send = vi.fn();
  handleServerRequest({ ...request, params: { ...(request.params as object), turnId: null } }, send);

  expect(JSON.parse(send.mock.calls[0][0])).toMatchObject({
    id: request.id,
    error: { code: -32602 },
  });
  expect(session().pendingInteractions).toEqual([]);
  expect(pendingUserInputs.size).toBe(0);
});

it('无法承接的 MCP 身份验证返回 RPC 错误，不挂起请求', () => {
  const { threadId } = setup();
  const sendRaw = vi.fn();
  handleServerRequest(
    {
      jsonrpc: '2.0',
      id: 'verification',
      method: 'mcpServer/elicitation/request',
      params: {
        threadId,
        turnId: null,
        serverName: 'server',
        mode: 'openai/userVerification',
        _meta: null,
        title: 'Verify',
        description: 'Verify account',
        challenge: 'opaque',
      },
    },
    sendRaw,
  );
  expect(JSON.parse(sendRaw.mock.calls[0][0])).toMatchObject({
    id: 'verification',
    error: { code: -32602 },
  });
  expect(pendingElicitations.size).toBe(0);
});

describe('断线期间的新交互恢复', () => {
  it('恢复多个同类请求，结束队尾不打断队首，作答后展示下一条', async () => {
    const { threadId, request, session } = setup();
    const second = {
      ...request,
      id: 'second',
      params: { ...(request.params as object), itemId: 'second-input' },
    };
    const third = {
      ...request,
      id: 'third',
      params: { ...(request.params as object), itemId: 'third-input' },
    };
    await restorePendingInteractions([threadId], async () => ({
      requests: [request, second, third],
    }));
    const first = session().pendingInteractions[0];
    expect(session().pendingInteractions).toHaveLength(3);
    resolveServerInteraction(threadId, 'third');
    expect(session().pendingInteractions).toHaveLength(2);
    expect(session().pendingInteractions[0]).toBe(first);
    resolveServerInteraction(threadId, request.id);
    expect(session().pendingInteractions).toMatchObject([
      { type: 'userInput', value: { id: 'second-input' } },
    ]);
  });

  it('恢复原 ID 和问题，重复快照不重置卡片', async () => {
    const { threadId, turnId, request, session, replaceState } = setup();
    const load = async () => ({ requests: [request] });
    await restorePendingInteractions([threadId], load);
    const pending =
      session().pendingInteractions.find((entry) => entry.type === 'userInput')?.value ?? null;
    expect(pending?.questions[0].question).toBe('继续吗？');
    expect(pendingUserInputs.get(pendingKey(threadId, 'input'))).toBe(request.id);
    expect(session().runtimeRenderEvents.at(-1)).toMatchObject({
      placement: { type: 'beforeFinalReply', turnId },
    });
    await restorePendingInteractions([threadId], load);
    expect(
      session().pendingInteractions.find((entry) => entry.type === 'userInput')?.value ?? null,
    ).toBe(pending);
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it('实时请求先于工作区会话挂载时，打开后能补出原问题', async () => {
    const { threadId, request, session } = setup();
    const client = rootClient!;
    setRootClient(null);
    handleServerRequest(request, vi.fn());
    setRootClient(client);
    expect(pendingUserInputs.get(pendingKey(threadId, 'input'))).toBe(request.id);
    expect(session().pendingInteractions).toEqual([]);

    await restorePendingInteractions([threadId], async () => ({ requests: [request] }));

    expect(session().pendingInteractions).toMatchObject([
      { type: 'userInput', value: { id: 'input' } },
    ]);
  });

  it('查询期间收到结束通知，即使此前没见过请求也不会复活', async () => {
    const { threadId, request, session } = setup();
    await restorePendingInteractions([threadId], async () => {
      resolveServerInteraction(threadId, request.id);
      return { requests: [request] };
    });
    expect(
      session().pendingInteractions.find((entry) => entry.type === 'userInput')?.value ?? null,
    ).toBeNull();
    expect(pendingUserInputs.size).toBe(0);
  });

  it('查询期间已手动作答，不因旧快照再次询问', async () => {
    const { threadId, request, replaceState } = setup();
    handleServerRequest(request, vi.fn());
    replaceState.mockClear();
    await restorePendingInteractions([threadId], async () => {
      respondPendingUserInput(threadId, 'input', vi.fn());
      return { requests: [request] };
    });
    expect(replaceState).not.toHaveBeenCalled();
    expect(pendingUserInputs.size).toBe(0);
  });

  it('实时到达的新请求优先于旧快照，相同实时请求也不重置卡片', async () => {
    const { threadId, request, replaceState } = setup();
    await restorePendingInteractions([threadId], async () => {
      const fresh = { ...request, id: 'new-request' };
      handleServerRequest(fresh, vi.fn());
      handleServerRequest(fresh, vi.fn());
      return { requests: [request] };
    });
    expect(pendingUserInputs.get(pendingKey(threadId, 'input'))).toBe('new-request');
    expect(replaceState).toHaveBeenCalledTimes(1);
  });

  it('不允许借恢复接口执行动态工具', async () => {
    const { threadId, request } = setup();
    await expect(
      restorePendingInteractions([threadId], async () => ({
        requests: [{ ...request, method: 'item/tool/call' }],
      })),
    ).rejects.toThrow('不允许恢复非交互请求');
  });
});

it.each([
  ['ssh:linux', { type: 'identified', environmentId: 'ssh:linux' }],
  ['local', { type: 'identified', environmentId: 'local' }],
  [null, { type: 'unreported' }],
])('恢复审批保留请求环境 %s', async (environmentId, environment) => {
  const { threadId, session } = setup();
  await restorePendingInteractions([threadId], async () => ({
    requests: [
      {
        jsonrpc: '2.0',
        id: 'approval-environment',
        method: 'item/commandExecution/requestApproval',
        params: { threadId, itemId: 'command', command: 'pwd', environmentId },
      },
    ],
  }));
  expect(session().pendingInteractions[0]).toMatchObject({
    type: 'approval',
    value: { environment },
  });
});

it('恢复权限审批后保留执行环境和原请求 ID，重复快照不重建卡片', async () => {
  const { threadId, session, replaceState } = setup();
  const request = {
    id: 'permission-environment',
    method: 'item/permissions/requestApproval',
    params: {
      threadId,
      turnId: 'turn',
      itemId: 'permission',
      environmentId: 'ssh:linux',
      startedAtMs: 123,
      cwd: '/workspace',
      reason: '需要联网',
      permissions: { network: { enabled: true }, fileSystem: null },
    },
  };
  const load = async () => ({ requests: [request] });
  await restorePendingInteractions([threadId], load);
  await restorePendingInteractions([threadId], load);
  expect(session().pendingInteractions[0]).toMatchObject({
    type: 'approval',
    value: {
      id: 'permission',
      kind: ApprovalKind.Permissions,
      environment: { type: 'identified', environmentId: 'ssh:linux' },
      reason: '需要联网',
    },
  });
  expect(replaceState).toHaveBeenCalledTimes(1);
  const send = vi.fn();
  respondPendingApproval(threadId, 'permission', ApprovalKind.Permissions, (entry) =>
    send(entry.id, approvalResponse(entry, 'turn')),
  );
  expect(send).toHaveBeenCalledWith(request.id, {
    permissions: { network: { enabled: true } },
    scope: 'turn',
  });
});

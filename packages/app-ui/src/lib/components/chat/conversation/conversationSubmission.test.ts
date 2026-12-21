import { describe, expect, it, vi } from 'vitest';
import type { BridgeClient } from '$lib/appServer';
import { UnconfirmedMessageDeliveryError } from '$lib/appServer/api/message-delivery';
import { BackendReplyLostError } from '$lib/appServer/runtime/pending';
import type { NewSessionIntent, SessionStatePayload } from '$lib/types';
import { createConversationSubmission } from './conversationSubmission.svelte';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { createSessionState } from '$lib/stores/sessionState';
import { createMockSession } from '$lib/bridge/mock/fixtures';
import { ChatRenderItemType } from '@ririv/agent-ui';
import { createThreadSelection } from '$lib/navigation/threadSelection.svelte';
import * as m from '$lib/paraglide/messages.js';

it('停止请求等待期间去重，失败反馈并允许重试', async () => {
  const pending = Promise.withResolvers<void>();
  const stop = vi
    .fn()
    .mockImplementationOnce(() => pending.promise)
    .mockResolvedValue(undefined);
  const error = vi.spyOn(sharedMessageStore, 'error').mockReturnValue(0);
  const controller = createConversationSubmission({
    bridge: { turnInterrupt: stop } as unknown as BridgeClient,
    getActiveSessionId: () => 'thread-1',
    getSession: createRunningSession,
    getNewSessionIntent: () => ({ type: 'default' }),
    onActivityStarted: vi.fn(),
  });
  try {
    const first = controller.interrupt();
    await controller.interrupt();
    expect(stop).toHaveBeenCalledOnce();
    pending.reject(new Error('offline'));
    await first;
    expect(error).not.toHaveBeenCalled();
    expect(controller.generationFailure).toMatchObject({
      type: 'interrupt', turnId: 'turn-1', message: m.chat_interrupt_still_running(),
    });
    await controller.generationFailure?.retry();
    expect(stop).toHaveBeenCalledTimes(2);
    expect(controller.generationFailure).toBeNull();
  } finally {
    error.mockRestore();
  }
});

it('继续失败绑定到中断的轮次，切换目标后不显示，重试只恢复原操作', async () => {
  const session = createMockSession('thread-1', '测试', 'Just now', [{
    type: ChatRenderItemType.UserMessage, turnId: 'turn-1',
    data: { id: 'user-1', content: '测试消息' },
  }], '/mock', { type: 'root' }, { type: 'none' });
  session.turns[0].status = 'interrupted';
  let thread: string | null = 'thread-1';
  const resume = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  const toast = vi.spyOn(sharedMessageStore, 'error');
  const controller = createConversationSubmission({
    bridge: { continueConversationTurn: resume } as unknown as BridgeClient,
    getActiveSessionId: () => thread, getSession: () => session,
    getNewSessionIntent: () => ({ type: 'default' }), onActivityStarted: vi.fn(),
  });
  try {
    await controller.continueGeneration();
    expect(controller.generationFailure).toMatchObject({
      type: 'continue', turnId: 'turn-1', message: m.chat_continue_failed(),
    });
    thread = 'other-thread';
    expect(controller.generationFailure).toBeNull();
    thread = 'thread-1';
    await controller.generationFailure?.retry();
    expect(resume.mock.calls).toEqual([['thread-1'], ['thread-1']]);
    expect(controller.generationFailure).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  } finally {
    toast.mockRestore();
  }
});

const submission = {
  text: '下一步检查测试',
  input: [{ type: 'text' as const, text: '下一步检查测试' }],
};

function createThreadSession(parentThreadId: string | null = null): SessionStatePayload {
  return createSessionState({
    threadId: 'thread-1', title: '测试会话', lastModified: '',
    parentThreadId, agentNickname: null, agentRole: null,
    canAcceptDirectInput: parentThreadId === null,
  });
}

function createRunningSession(): SessionStatePayload {
  return { ...createThreadSession(), agentTurnRunning: true, currentTurnId: 'turn-1' };
}

function createHarness(session: SessionStatePayload | null) {
  const queueConversationTurn = vi.fn(async () => ({
    id: 'queued-1',
    input: submission.input,
    clientUserMessageId: 'message-1',
  }));
  const steerConversationTurn = vi.fn(async () => undefined);
  const submitConversationTurn = vi.fn<BridgeClient['submitConversationTurn']>(async () => undefined);
  const threadRevert = vi.fn(async () => undefined);
  const checkConversationMessageDelivery = vi.fn<BridgeClient['checkConversationMessageDelivery']>();
  const bridge = {
    queueConversationTurn,
    steerConversationTurn,
    submitConversationTurn,
    threadRevert,
    checkConversationMessageDelivery,
  } as unknown as BridgeClient;
  const controller = createConversationSubmission({
    bridge,
    getActiveSessionId: () => 'thread-1',
    getSession: () => session,
    getNewSessionIntent: () => ({ type: 'default' }),
    onActivityStarted: vi.fn(),
  });

  return { controller, queueConversationTurn, steerConversationTurn, submitConversationTurn, threadRevert,
    checkConversationMessageDelivery };
}

it('断线时等待，连接恢复后只自动核对一次，已送达不重发', async () => {
  const { controller, submitConversationTurn, checkConversationMessageDelivery } = createHarness(createThreadSession());
  submitConversationTurn.mockRejectedValueOnce(new UnconfirmedMessageDeliveryError(new BackendReplyLostError()));
  const check = Promise.withResolvers<'accepted'>();
  checkConversationMessageDelivery.mockReturnValueOnce(check.promise);
  await expect(controller.send(submission)).resolves.toBe(true);
  expect(controller.failure).toMatchObject({ type: 'delivery-pending', message: m.chat_delivery_unconfirmed() });
  await controller.synchronizeDelivery(false);
  expect(checkConversationMessageDelivery).not.toHaveBeenCalled();
  const checking = controller.synchronizeDelivery(true);
  expect(controller.failure).toMatchObject({ type: 'delivery-pending', message: m.chat_delivery_checking() });
  await controller.synchronizeDelivery(true);
  expect(checkConversationMessageDelivery).toHaveBeenCalledOnce();
  check.resolve('accepted');
  await checking;
  expect(checkConversationMessageDelivery).toHaveBeenCalledWith(
    'thread-1', submitConversationTurn.mock.calls[0][0].clientUserMessageId,
  );
  expect(submitConversationTurn).toHaveBeenCalledOnce();
  expect(controller.failure).toBeNull();
});

it('收到具有相同客户端消息 ID 的正文条目时，直接确认且不再查询', async () => {
  const session = createThreadSession();
  const { controller, submitConversationTurn, checkConversationMessageDelivery } = createHarness(session);
  submitConversationTurn.mockRejectedValueOnce(new UnconfirmedMessageDeliveryError(new BackendReplyLostError()));
  await controller.send(submission);
  const other = createMockSession('thread-1', '测试', 'Just now', [{
    type: ChatRenderItemType.UserMessage, turnId: 'turn-1',
    data: { id: 'server-message', content: submission.text },
  }], '/mock', { type: 'root' }, { type: 'none' });
  const message = other.turns[0].items[0];
  if (message.type !== 'userMessage') throw new Error('Mock 缺少用户消息');
  message.clientId = submitConversationTurn.mock.calls[0][0].clientUserMessageId!;
  session.turns = other.turns;
  await controller.synchronizeDelivery(true);
  expect(checkConversationMessageDelivery).not.toHaveBeenCalled();
  expect(submitConversationTurn).toHaveBeenCalledOnce();
  expect(controller.failure).toBeNull();
});

it('无法核对或首次没有查到时不发送，明确选择重发后仍先核对并沿用原消息 ID', async () => {
  const { controller, submitConversationTurn, checkConversationMessageDelivery } = createHarness(createThreadSession());
  submitConversationTurn.mockRejectedValueOnce(new UnconfirmedMessageDeliveryError(new BackendReplyLostError()));
  checkConversationMessageDelivery.mockRejectedValueOnce(new BackendReplyLostError());
  checkConversationMessageDelivery.mockResolvedValue('not-found');
  await controller.send(submission);
  await controller.synchronizeDelivery(true);
  async function click(action: 'retry' | 'resend' = 'retry') {
    const failure = controller.failure;
    if (failure?.type !== 'retained-submission') throw new Error('未保留待核对的消息');
    const run = failure[action];
    if (!run) throw new Error('未提供预期的投递操作');
    await run();
  }
  expect(controller.failure).toMatchObject({ message: m.chat_delivery_check_failed(), retryLabel: m.chat_check_delivery() });
  await controller.synchronizeDelivery(true);
  expect(checkConversationMessageDelivery).toHaveBeenCalledOnce();
  await click();
  expect(controller.failure).toMatchObject({ message: m.chat_delivery_not_found(), retryLabel: m.chat_check_delivery() });
  await click();
  expect(submitConversationTurn).toHaveBeenCalledOnce();
  await click('resend');
  expect(checkConversationMessageDelivery).toHaveBeenCalledTimes(4);
  expect(submitConversationTurn).toHaveBeenCalledTimes(2);
  expect(submitConversationTurn.mock.calls[1]).toEqual(submitConversationTurn.mock.calls[0]);
  expect(controller.failure).toBeNull();
});

function createNewSessionHarness(
  intent: NewSessionIntent,
  getActiveSessionId: () => string | null = () => null,
) {
  const modelConfigurationRead = vi.fn(async () => ({
    model: 'gpt-5.5',
    modelProvider: 'openai',
    serviceTier: 'default',
  }));
  const startConversation = vi.fn<BridgeClient['startConversation']>(async () => ({
    threadId: 'thread-new',
  }));
  const submitConversationTurn = vi.fn(async () => undefined);
  const navigation = createThreadSelection();
  const bridge = {
    navigation,
    modelConfigurationRead,
    readProject: vi.fn(async () => ({
      id: 'workspace-1', name: 'project', environmentId: null,
      path: '/Users/me/project', roots: ['/Users/me/project'],
    })),
    prepareConversationTarget: vi.fn(async (cwd: string | null) => ({ type: 'local', cwd })),
    startConversation,
    submitConversationTurn,
  } as unknown as BridgeClient;
  const controller = createConversationSubmission({
    bridge,
    getActiveSessionId,
    getSession: () => null,
    getNewSessionIntent: () => intent,
    onActivityStarted: vi.fn(),
  });

  return { controller, navigation, modelConfigurationRead, startConversation, submitConversationTurn };
}

describe('会话消息投递', () => {
  const historyEdit = {
    type: 'editing' as const, threadId: 'thread-1', beforeTurnId: 'turn-2',
    originalContent: '原来的消息', previousDraft: '普通草稿',
  };
  it('新会话准备期间切走，消息仍发到新会话，但界面留在用户后来选中的会话', async () => {
    const { controller, navigation, modelConfigurationRead, submitConversationTurn } =
      createNewSessionHarness({ type: 'default' });
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof modelConfigurationRead>>>();
    modelConfigurationRead.mockReturnValueOnce(pending.promise);
    const sending = controller.send(submission);
    navigation.begin('other').select('other');
    pending.resolve({ model: 'gpt-5.5', modelProvider: 'openai', serviceTier: 'default' });
    await expect(sending).resolves.toBe(true);
    expect(navigation.activeThreadId).toBe('other');
    expect(submitConversationTurn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ threadId: 'thread-new' }),
    );
  });

  it('回退失败与普通发送使用同一错误，错误只保留在当前编辑目标', async () => {
    const { controller, threadRevert, submitConversationTurn } = createHarness(createThreadSession());
    threadRevert.mockRejectedValueOnce(new Error('回退失败'));
    const onReverted = vi.fn(() => true);
    const intent = { type: 'replace-history' as const, edit: historyEdit, onReverted };
    await expect(controller.send(submission, {}, intent)).resolves.toBe(false);
    expect(controller.failureForHistoryEdit(historyEdit)).toEqual({
      type: 'draft', message: m.chat_send_failed(), delivery: 'queue',
    });
    expect(controller.failure).toBeNull();
    expect(controller.failureForHistoryEdit({ ...historyEdit })).toBeNull();
    expect(onReverted).not.toHaveBeenCalled();
    expect(submitConversationTurn).not.toHaveBeenCalled();
    await expect(controller.send(submission, {}, intent)).resolves.toBe(true);
    expect(threadRevert.mock.calls).toEqual([['thread-1', 'turn-2'], ['thread-1', 'turn-2']]);
    expect(onReverted).toHaveBeenCalledOnce();
    expect(submitConversationTurn).toHaveBeenCalledOnce();
  });

  it('成功回退后发送失败转为普通发送重试，只回退一次', async () => {
    const { controller, threadRevert, submitConversationTurn } = createHarness(createThreadSession());
    submitConversationTurn.mockRejectedValueOnce(new Error('发送失败'));
    const onReverted = vi.fn(() => true);
    await expect(controller.send(submission, {}, {
      type: 'replace-history', edit: historyEdit, onReverted,
    })).resolves.toBe(false);
    expect(onReverted).toHaveBeenCalledOnce();
    expect(controller.failureForHistoryEdit(historyEdit)).toBeNull();
    expect(controller.failure).toEqual({ type: 'draft', message: m.chat_send_failed(), delivery: 'queue' });
    await expect(controller.send(submission)).resolves.toBe(true);
    expect(threadRevert).toHaveBeenCalledOnce();
    expect(submitConversationTurn).toHaveBeenCalledTimes(2);
  });

  it('失败留在当前草稿，重试成功后清除，不发全局通知', async () => {
    const { controller, submitConversationTurn } = createHarness(createThreadSession());
    const toast = vi.spyOn(sharedMessageStore, 'error');
    try {
      submitConversationTurn.mockRejectedValueOnce(new Error('offline'));
      await expect(controller.send(submission)).resolves.toBe(false);
      expect(controller.failure).toMatchObject({ type: 'draft', delivery: 'queue' });
      expect(toast).not.toHaveBeenCalled();
      await expect(controller.send(submission)).resolves.toBe(true);
      expect(controller.failure).toBeNull();
      expect(submitConversationTurn).toHaveBeenCalledTimes(2);
    } finally {
      toast.mockRestore();
    }
  });

  it('首条消息重试只使用已经创建的会话，不重复创建或清除其他草稿', async () => {
    let active: string | null = null;
    const { controller, startConversation, submitConversationTurn } = createNewSessionHarness(
      { type: 'default' }, () => active,
    );
    startConversation.mockImplementationOnce(async () => {
      active = 'thread-new';
      return { threadId: active };
    });
    submitConversationTurn.mockRejectedValueOnce(new Error('offline'));
    const accepted = vi.fn();
    await expect(controller.send(submission, { onDeferredAccepted: accepted })).resolves.toBe(false);
    const failure = controller.failure;
    if (failure?.type !== 'retained-submission') throw new Error('首条消息应该保留');
    expect(failure.text).toBe(submission.text);
    active = 'another-thread';
    expect(controller.failure).toBeNull();
    await failure.retry();
    expect(submitConversationTurn).toHaveBeenCalledTimes(1);
    expect(accepted).not.toHaveBeenCalled();
    active = 'thread-new';
    await failure.retry();
    expect(startConversation).toHaveBeenCalledOnce();
    expect(submitConversationTurn).toHaveBeenLastCalledWith({
      threadId: active, input: submission.input, mode: 'chat', clientUserMessageId: expect.any(String),
    });
    expect(submitConversationTurn.mock.calls[1]).toEqual(submitConversationTurn.mock.calls[0]);
    expect(accepted).toHaveBeenCalledOnce();
    expect(controller.failure).toBeNull();
    await failure.retry();
    expect(submitConversationTurn).toHaveBeenCalledTimes(2);
  });
  it('父会话管理的子 Agent 不会开始、排队或插话', async () => {
    const { controller, queueConversationTurn, steerConversationTurn, submitConversationTurn } =
      createHarness({ ...createThreadSession('parent'), agentTurnRunning: true });
    await expect(controller.send(submission)).resolves.toBe(false);
    await expect(controller.send(submission, { delivery: 'steer' })).resolves.toBe(false);
    expect(queueConversationTurn).not.toHaveBeenCalled();
    expect(steerConversationTurn).not.toHaveBeenCalled();
    expect(submitConversationTurn).not.toHaveBeenCalled();
  });
  it('读取模型配置期间改变草稿环境，不改变本次发送的目标', async () => {
    let environmentId = 'ssh:A';
    let intent: NewSessionIntent = { type: 'project', projectId: 'A' };
    const project = { id: 'A', name: 'A', environmentId: 'ssh:A', path: '/A/project', roots: ['/A/project'] };
    let resolveModel!: (value: unknown) => void;
    const startConversation = vi.fn(async () => ({ threadId: 'new' }));
    const bridge = {
      navigation: createThreadSelection(),
      readProject: vi.fn(async () => project),
      prepareConversationTarget: async (cwd: string) => ({
        type: 'external',
        binding: { environmentId, cwd },
      }),
      modelConfigurationRead: () =>
        new Promise((resolve) => {
          resolveModel = resolve;
        }),
      startConversation,
      submitConversationTurn: vi.fn(),
    } as unknown as BridgeClient;
    const controller = createConversationSubmission({
      bridge,
      getActiveSessionId: () => null,
      getSession: () => null,
      getNewSessionIntent: () => intent,
      onActivityStarted: vi.fn(),
    });
    const sending = controller.send(submission);
    await vi.waitFor(() => expect(resolveModel).toBeTypeOf('function'));
    environmentId = 'ssh:B';
    intent = { type: 'default' };
    resolveModel({ model: 'test', modelProvider: 'test', serviceTier: null });
    expect(await sending).toBe(true);
    expect(startConversation).toHaveBeenCalledWith(expect.anything(), {
      type: 'external',
      binding: { environmentId: 'ssh:A', cwd: '/A/project' },
    }, project);
  });
  it('任务运行时默认加入下一轮队列', async () => {
    const { controller, queueConversationTurn, steerConversationTurn, submitConversationTurn } =
      createHarness(createRunningSession());

    await expect(controller.send(submission)).resolves.toBe(true);

    expect(queueConversationTurn).toHaveBeenCalledWith('thread-1', submission.input, expect.any(String));
    expect(steerConversationTurn).not.toHaveBeenCalled();
    expect(submitConversationTurn).not.toHaveBeenCalled();
  });

  it('任务运行时仅在显式选择后补充当前轮', async () => {
    const { controller, queueConversationTurn, steerConversationTurn } =
      createHarness(createRunningSession());

    await expect(controller.send(submission, { delivery: 'steer' })).resolves.toBe(true);

    expect(steerConversationTurn).toHaveBeenCalledWith({
      threadId: 'thread-1',
      expectedTurnId: 'turn-1',
      input: submission.input,
      clientUserMessageId: expect.any(String),
    });
    expect(queueConversationTurn).not.toHaveBeenCalled();
  });

  it('空闲任务仍按选择的对话模式直接开始一轮', async () => {
    const idleSession = createThreadSession();
    const { controller, queueConversationTurn, submitConversationTurn } =
      createHarness(idleSession);

    await expect(controller.send(submission, { mode: 'plan' })).resolves.toBe(true);

    expect(submitConversationTurn).toHaveBeenCalledWith({
      threadId: 'thread-1',
      input: submission.input,
      mode: 'plan',
      clientUserMessageId: expect.any(String),
    });
    expect(queueConversationTurn).not.toHaveBeenCalled();
  });

  it('工作区草稿创建会话时只传递正式 cwd', async () => {
    const { controller, startConversation, submitConversationTurn } = createNewSessionHarness({
      type: 'project',
      projectId: 'workspace-1',
    });

    await expect(controller.send(submission)).resolves.toBe(true);

    expect(startConversation).toHaveBeenCalledWith(
      {
        model: 'gpt-5.5',
        modelProvider: 'openai',
        serviceTier: 'default',
      },
      { type: 'local', cwd: '/Users/me/project' },
      expect.objectContaining({ id: 'workspace-1' }),
    );
    expect(startConversation.mock.calls[0]?.[0]).not.toHaveProperty('projectId');
    expect(submitConversationTurn).toHaveBeenCalledWith({
      threadId: 'thread-new',
      input: submission.input,
      mode: 'chat',
      clientUserMessageId: expect.any(String),
    });
  });

  it('默认草稿创建会话时显式传递空 cwd', async () => {
    const { controller, startConversation } = createNewSessionHarness({ type: 'default' });

    await expect(controller.send(submission)).resolves.toBe(true);

    expect(startConversation).toHaveBeenCalledWith(expect.anything(), { type: 'local', cwd: null }, undefined);
  });
});

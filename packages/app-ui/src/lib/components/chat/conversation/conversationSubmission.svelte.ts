import type { BridgeClient } from '$lib/appServer';
import type { ComposerInput, ConversationPermissionMode } from '@ririv/codex-api-adapter';
import type { NewSessionIntent, SessionStatePayload } from '$lib/types';
import * as m from '$lib/paraglide/messages.js';
import { ExecutionEnvironmentUnavailableError } from '$lib/appServer/api/execution-providers';
import { UnconfirmedMessageDeliveryError } from '$lib/appServer/api/message-delivery';
import { randomId, safeErrorKind } from '@ririv/shared-kit';
import { allowsDirectInput } from '$lib/subagents/directInput';
import { SvelteMap } from 'svelte/reactivity';
import { BridgeConnectionPhase, bridgeConnection } from '$lib/stores/bridgeConnection.svelte';
import { createConversationDelivery, type RetainedDeliveryFeedback } from './conversationDelivery.svelte';
import type { EditingHistoryMessage } from './historyMessageEdit';

export type ComposerSubmission = { text: string; input: ComposerInput[] };
export type ConversationSubmissionMode = 'chat' | 'plan';
export type ConversationDeliveryMode = 'queue' | 'steer';
export type ConversationSubmissionOptions = {
  mode?: ConversationSubmissionMode;
  delivery?: ConversationDeliveryMode;
  newThreadPermissionMode?: ConversationPermissionMode;
  onDeferredAccepted?: () => void;
};

export type ConversationSendFailure =
  | { type: 'draft'; message: string; delivery: ConversationDeliveryMode }
  | RetainedDeliveryFeedback
  | { type: 'edit-action'; message: string; retry: () => Promise<void> }
  | { type: 'preview'; message: string; retry: () => Promise<void> };

export type ConversationGenerationFailure = {
  message: string;
  retry: () => Promise<void>;
} & (
  | { type: 'continue'; turnId: string }
  | { type: 'interrupt'; turnId: string | null }
);

type ConversationSendIntent =
  | { type: 'send' }
  | { type: 'replace-history'; edit: EditingHistoryMessage; onReverted: () => boolean };

type ConversationSubmissionDependencies = {
  bridge: BridgeClient;
  getActiveSessionId: () => string | null;
  getSession: () => SessionStatePayload | null;
  getNewSessionIntent: () => NewSessionIntent;
  onActivityStarted: () => void;
};

export function createConversationSubmission(dependencies: ConversationSubmissionDependencies) {
  const { bridge, getActiveSessionId, getSession, getNewSessionIntent, onActivityStarted } =
    dependencies;
  let isCreatingSession = $state(false);
  const sendFailures = new SvelteMap<string | null, {
    edit: EditingHistoryMessage | null;
    feedback: ConversationSendFailure;
  }>();
  const generationFailures = new SvelteMap<string, ConversationGenerationFailure>();
  const pendingGenerationActions = new Set<string>();
  const deliveryFeedback = createConversationDelivery(bridge, (threadId) =>
    getActiveSessionId() === threadId && !isCreatingSession);

  function synchronizeDelivery(ready: boolean) {
    return deliveryFeedback.synchronize(ready, getSession());
  }

  function observeDelivery() {
    $effect(() => {
      void synchronizeDelivery(bridgeConnection.phase === BridgeConnectionPhase.Ready);
    });
  }

  function prepareThreadSend(
    threadId: string,
    submission: ComposerSubmission,
    mode: ConversationSubmissionMode,
    delivery: ConversationDeliveryMode,
    clientUserMessageId: string,
  ) {
    const session = getSession();
    if (session?.sessionItem.threadId === threadId && session.agentTurnRunning) {
      if (delivery === 'steer') {
        if (!session.currentTurnId) throw new Error('运行中的会话缺少 currentTurnId');
        const expectedTurnId = session.currentTurnId;
        return () => bridge.steerConversationTurn({
          threadId,
          expectedTurnId,
          input: submission.input,
          clientUserMessageId,
        });
      }
      return () => bridge.queueConversationTurn(threadId, submission.input, clientUserMessageId);
    }

    return () => bridge.submitConversationTurn({ threadId, input: submission.input, mode, clientUserMessageId });
  }

  async function send(
    submission: ComposerSubmission,
    options?: ConversationSubmissionOptions,
    intent: ConversationSendIntent = { type: 'send' },
  ) {
    const selectedSession = getSession();
    if (selectedSession && !allowsDirectInput(selectedSession.sessionItem)) return false;
    const mode = options?.mode ?? 'chat';
    const delivery = options?.delivery ?? 'queue';
    const activeSessionId = getActiveSessionId();
    if (intent.type === 'replace-history' && intent.edit.threadId !== activeSessionId) return false;
    sendFailures.delete(activeSessionId);
    const clientUserMessageId = randomId();

    function messageFor(error: unknown) {
      return error instanceof ExecutionEnvironmentUnavailableError ? error.message : m.chat_send_failed();
    }

    function failDraft(error: unknown, edit: EditingHistoryMessage | null = null) {
      sendFailures.set(activeSessionId, {
        edit,
        feedback: { type: 'draft', message: messageFor(error), delivery },
      });
    }

    function rememberDelivery(
      threadId: string,
      transmit: () => Promise<unknown>,
      state: Parameters<typeof deliveryFeedback.remember>[1],
    ) {
      deliveryFeedback.remember({
        threadId, clientUserMessageId, text: submission.text, transmit, messageFor,
        onAccepted: options?.onDeferredAccepted,
      }, state);
    }

    if (activeSessionId) {
      let edit = intent.type === 'replace-history' ? intent.edit : null;
      let transmit: (() => Promise<unknown>) | undefined;
      try {
        if (intent.type === 'replace-history') {
          await bridge.threadRevert(activeSessionId, intent.edit.beforeTurnId);
          if (!intent.onReverted() || activeSessionId !== getActiveSessionId()) return false;
          // 回退确认成功后，只剩普通发送；它的重试不能再回退。
          edit = null;
        }
        onActivityStarted();
        transmit = prepareThreadSend(activeSessionId, submission, mode, delivery, clientUserMessageId);
        await transmit();
        return true;
      } catch (error) {
        if (transmit && error instanceof UnconfirmedMessageDeliveryError) {
          rememberDelivery(activeSessionId, transmit, { type: 'waiting' });
          return true; // 草稿由保留的提交接管，避免同一份内容又从输入栏发送。
        }
        console.error('Failed to send message', safeErrorKind(error));
        failDraft(error, edit);
        return false;
      }
    }

    onActivityStarted();
    if (isCreatingSession) return false;
    isCreatingSession = true;
    // 在读取模型和准备环境之前捕获打开意图，避免开新会话期间把用户从别处拉回来。
    const selection = bridge.navigation.begin();
    let startedThreadId: string | null = null;
    let transmit: (() => Promise<unknown>) | undefined;

    try {
      const newSessionIntent = getNewSessionIntent();
      const project = newSessionIntent.type === 'project'
        ? await bridge.readProject(newSessionIntent.projectId)
        : undefined;
      const targetPromise = bridge.prepareConversationTarget(
        project?.path ?? null,
        project,
      );
      const [target, modelConfiguration] = await Promise.all([
        targetPromise,
        bridge.modelConfigurationRead(),
      ]);
      const response = await bridge.startConversation(
        {
          model: modelConfiguration.model,
          modelProvider: modelConfiguration.modelProvider,
          serviceTier: modelConfiguration.serviceTier,
          permissionMode: options?.newThreadPermissionMode,
        },
        target,
        project,
      );
      startedThreadId = response.threadId;
      selection.select(startedThreadId);
      transmit = prepareThreadSend(startedThreadId, submission, mode, delivery, clientUserMessageId);
      await transmit();
      return true;
    } catch (error) {
      console.error('Failed to create thread for first message', safeErrorKind(error));
      if (startedThreadId === null) failDraft(error);
      else {
        const threadId = startedThreadId;
        const retryTransmit = transmit ?? (async () =>
          prepareThreadSend(threadId, submission, mode, delivery, clientUserMessageId)());
        if (error instanceof UnconfirmedMessageDeliveryError) {
          rememberDelivery(threadId, retryTransmit, { type: 'waiting' });
          return true;
        }
        rememberDelivery(threadId, retryTransmit, { type: 'send-failed', message: messageFor(error) });
      }
      return false;
    } finally {
      isCreatingSession = false;
    }
  }

  async function continueGeneration() {
    const activeSessionId = getActiveSessionId();
    const session = getSession();
    if (!activeSessionId || !session || session.agentTurnRunning ||
        !allowsDirectInput(session.sessionItem)) return;
    const turn = session.turns.at(-1);
    if (turn?.status !== 'interrupted') return;
    const key = JSON.stringify(['continue', activeSessionId, turn.id]);
    if (pendingGenerationActions.has(key)) return;
    pendingGenerationActions.add(key);
    generationFailures.delete(activeSessionId);

    onActivityStarted();
    try {
      await bridge.continueConversationTurn(activeSessionId);
    } catch (error) {
      console.error('Failed to continue generation', safeErrorKind(error));
      generationFailures.set(activeSessionId, {
        type: 'continue',
        turnId: turn.id,
        message: error instanceof ExecutionEnvironmentUnavailableError ? error.message : m.chat_continue_failed(),
        retry: continueGeneration,
      });
    } finally {
      pendingGenerationActions.delete(key);
    }
  }

  async function interrupt() {
    const activeSessionId = getActiveSessionId();
    const session = getSession();
    if (!activeSessionId || !session?.agentTurnRunning) return;
    const turnId = session.currentTurnId;
    const key = JSON.stringify(['interrupt', activeSessionId, turnId]);
    if (pendingGenerationActions.has(key)) return;
    pendingGenerationActions.add(key);
    generationFailures.delete(activeSessionId);
    try {
      if (!turnId) throw new Error('运行中的会话缺少 currentTurnId');
      await bridge.turnInterrupt(activeSessionId, turnId);
    } catch (error) {
      console.error('停止生成失败', safeErrorKind(error));
      generationFailures.set(activeSessionId, {
        type: 'interrupt',
        turnId,
        message: m.chat_interrupt_still_running(),
        retry: interrupt,
      });
    } finally {
      pendingGenerationActions.delete(key);
    }
  }

  function failureFor(edit: EditingHistoryMessage | null) {
    const threadId = getActiveSessionId();
    const failure = sendFailures.get(threadId);
    if (failure?.edit === edit) return failure.feedback;
    return edit === null && threadId ? deliveryFeedback.feedbackFor(threadId) : null;
  }

  return {
    get failure() {
      return failureFor(null);
    },
    failureForHistoryEdit: failureFor,
    observeDelivery,
    synchronizeDelivery,
    get generationFailure(): ConversationGenerationFailure | null {
      const threadId = getActiveSessionId();
      const session = getSession();
      if (!threadId || session?.sessionItem.threadId !== threadId) return null;
      const failure = generationFailures.get(threadId);
      if (failure?.type === 'interrupt') {
        return session.agentTurnRunning && session.currentTurnId === failure.turnId ? failure : null;
      }
      const lastTurn = session.turns.at(-1);
      return failure?.type === 'continue' && !session.agentTurnRunning &&
        lastTurn?.status === 'interrupted' && lastTurn.id === failure.turnId ? failure : null;
    },
    send,
    interrupt,
    continueGeneration,
  };
}

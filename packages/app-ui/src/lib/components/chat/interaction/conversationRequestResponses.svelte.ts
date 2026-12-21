import {
  encodeUserInput, type PendingUserInput, type ElicitationContent, type ElicitationMetadata,
  type UserInputAnswers,
} from '@ririv/agent-ui';
import { safeErrorKind } from '@ririv/shared-kit';
import type { BridgeClient } from '$lib/appServer';
import type { SessionStatePayload } from '$lib/types';
import { mockChatFailure } from '$lib/components/debug/mock-scenarios/chatFailures.svelte';
import { conversationRequestCardKey } from './conversationInteraction';
import { isFileChangeFeedback } from './fileChangeApproval';

type Dependencies = {
  bridge: BridgeClient;
  getActiveSessionId: () => string | null;
  getSession: () => SessionStatePayload | null;
  getMockFailure: () => typeof mockChatFailure.current;
};

/** 按会话与队首请求管理交互卡片的答案、回复失败重试及文件反馈。 */
export function createConversationRequestResponses({
  bridge, getActiveSessionId, getSession, getMockFailure,
}: Dependencies) {
  const activeSessionId = $derived(getActiveSessionId());
  const session = $derived(getSession());
  const mockFailure = $derived(getMockFailure());
  let fileChangeFeedbackThread = $state<string | null>(null);

  let userInputAnswers = $state<UserInputAnswers>({});

  let currentInteraction = $derived(session?.pendingInteractions[0]);
  let interactionFailure = $state.raw<{ key: string; retry: () => void } | null>(null);
  const previewInteractionFailure = $derived.by(() => {
    const request = currentInteraction;
    const preview = mockFailure;
    if (preview?.type !== 'interaction' || request?.type !== 'userInput' ||
      request.value.id !== preview.requestId) return null;
    return { key: conversationRequestCardKey(preview.threadId, request), retry: handleSubmitUserInput };
  });
  let pendingUserInput = $derived(
    currentInteraction?.type === 'userInput' ? currentInteraction.value : null,
  );
  let pendingApproval = $derived(
    currentInteraction?.type === 'approval' ? currentInteraction.value : null,
  );
  let pendingElicitation = $derived(
    currentInteraction?.type === 'elicitation' ? currentInteraction.value : null,
  );
  let answerRequestKey: string | null = null;
  $effect(() => {
    const key = pendingUserInput ? JSON.stringify([activeSessionId, pendingUserInput.id]) : null;
    if (key === answerRequestKey) return;
    answerRequestKey = key;
    userInputAnswers = pendingUserInput ? initUserInputAnswers(pendingUserInput) : {};
  });

  function initUserInputAnswers(pending: PendingUserInput) {
    const next: UserInputAnswers = {};
    pending.questions.forEach((q) => {
      next[q.id] = { selected: [], other: '' };
    });
    return next;
  }

  function sendInteractionResponse(send: () => void) {
    if (!activeSessionId || !currentInteraction) return;
    const key = conversationRequestCardKey(activeSessionId, currentInteraction);
    const preview = mockFailure;
    if (preview?.type === 'interaction' && previewInteractionFailure?.key === key) {
      mockChatFailure.clear(preview);
    }
    try {
      send();
      if (interactionFailure?.key === key) interactionFailure = null;
    } catch (error) {
      console.error('交互回复发送失败，请求保留以便重试', safeErrorKind(error));
      interactionFailure = { key, retry: () => {
        if (activeSessionId && currentInteraction &&
          conversationRequestCardKey(activeSessionId, currentInteraction) === key) {
          sendInteractionResponse(send);
        }
      } };
    }
  }

  function handleSubmitUserInput() {
    const pending = pendingUserInput;
    if (!pending || !activeSessionId) return;
    sendInteractionResponse(() =>
      bridge.respondUserInput(
        activeSessionId!,
        pending.id,
        encodeUserInput(pending, userInputAnswers),
        'answered',
      ),
    );
  }

  function handleCancelUserInput() {
    const pending = pendingUserInput;
    if (!pending || !activeSessionId) return;
    sendInteractionResponse(() =>
      bridge.respondUserInput(
        activeSessionId!,
        pending.id,
        encodeUserInput(pending, {}),
        'cancelled',
      ),
    );
  }

  function handleResolveElicitation(
    decision: 'accept' | 'decline' | 'cancel',
    content?: ElicitationContent,
    meta?: ElicitationMetadata,
  ) {
    const pending = pendingElicitation;
    if (!pending || !activeSessionId) return;
    sendInteractionResponse(() =>
      bridge.resolveElicitation(activeSessionId!, pending.requestId, decision, content, meta),
    );
  }

  function handleDenyApproval() {
    if (!pendingApproval || !activeSessionId) return;
    const pending = pendingApproval;
    sendInteractionResponse(() => bridge.denyCommand(activeSessionId!, pending.id, pending.kind));
  }

  function handleApproveApproval(actionId?: string) {
    if (!pendingApproval || !activeSessionId) return;
    const pending = pendingApproval;
    const threadId = activeSessionId;
    sendInteractionResponse(() => {
      bridge.approveCommand(threadId, pending.id, pending.kind, actionId);
      if (isFileChangeFeedback(pending, actionId)) fileChangeFeedbackThread = threadId;
    });
  }

  return {
    get answers() { return userInputAnswers; },
    set answers(value: UserInputAnswers) { userInputAnswers = value; },
    get failure() { return previewInteractionFailure ?? interactionFailure; },
    get feedback() { return fileChangeFeedbackThread !== null && fileChangeFeedbackThread === activeSessionId; },
    clearFeedback(threadId: string | null) {
      if (threadId === fileChangeFeedbackThread) fileChangeFeedbackThread = null;
    },
    handleSubmitUserInput,
    handleCancelUserInput,
    handleResolveElicitation,
    handleDenyApproval,
    handleApproveApproval,
  };
}

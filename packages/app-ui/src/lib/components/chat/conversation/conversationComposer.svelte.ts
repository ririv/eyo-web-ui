import { untrack } from 'svelte';
import { safeErrorKind } from '@ririv/shared-kit';
import type { BridgeClient } from '$lib/appServer';
import type { NewSessionIntent, SessionStatePayload } from '$lib/types';
import { allowsDirectInput } from '$lib/subagents/directInput';
import { mockChatFailure } from '$lib/components/debug/mock-scenarios/chatFailures.svelte';
import * as m from '$lib/paraglide/messages.js';
import {
  isCurrentHistoryMessageEdit,
  startHistoryMessageEdit,
  type EditingHistoryMessage,
  type HistoryMessageEditMode,
} from './historyMessageEdit';
import type { QueueManagementComposerMethods, QueueManagementMode } from './conversationQueue.svelte';
import { createConversationQueueEditor } from './conversationQueueEditor.svelte';
import { createConversationSubmission, type ConversationSendFailure } from './conversationSubmission.svelte';
import type { createConversationScroll } from './conversationScroll.svelte';

type ComposerManagementMode =
  | { type: 'idle' }
  | Extract<HistoryMessageEditMode, { type: 'editing' }>
  | Extract<QueueManagementMode, { type: 'managing' }>;

type Dependencies = {
  bridge: BridgeClient;
  getActiveSessionId: () => string | null;
  getSession: () => SessionStatePayload | null;
  getNewSessionIntent: () => NewSessionIntent;
  getMessagesContainer: () => HTMLDivElement | undefined;
  getMockFailure: () => typeof mockChatFailure.current;
  conversationScroll: Pick<
    ReturnType<typeof createConversationScroll>,
    'followLatest' | 'preserveElementPosition' | 'centerElement' | 'scrollToBottom'
  >;
  onAccepted: (threadId: string | null) => void;
};

/** 统一持有聊天输入栏的发送、历史编辑与排队管理。 */
export function createConversationComposer({
  bridge, getActiveSessionId, getSession, getNewSessionIntent, getMessagesContainer,
  getMockFailure, conversationScroll, onAccepted,
}: Dependencies) {
  const activeSessionId = $derived(getActiveSessionId());
  const session = $derived(getSession());
  const messagesContainer = $derived(getMessagesContainer());
  const mockFailure = $derived(getMockFailure());
  let inputMethods = $state.raw<QueueManagementComposerMethods | null>(null);

  const conversationSubmission = createConversationSubmission({
    bridge,
    getActiveSessionId: () => activeSessionId,
    getSession: () => session,
    getNewSessionIntent,
    onActivityStarted: conversationScroll.followLatest,
  });
  conversationSubmission.observeDelivery();
  const composerFailure = $derived.by<ConversationSendFailure | null>(() => {
    if (composerManagementMode.type === 'managing') {
      return queue.failure;
    }
    if (composerManagementMode.type === 'editing') {
      return conversationSubmission.failureForHistoryEdit(composerManagementMode);
    }
    const preview = mockFailure;
    if (preview?.type !== 'send') return conversationSubmission.failure;
    return {
      type: 'preview',
      message: m.chat_send_failed(),
      retry: async () => {
        if (mockFailure !== preview) return;
        const text = m.mock_chat_retry_message();
        if (await conversationSubmission.send({ text, input: [{ type: 'text', text }] })) {
          mockChatFailure.clear(preview);
        }
      },
    };
  });
  let composerManagementMode = $state<ComposerManagementMode>({ type: 'idle' });
  let historyMessageEditMode = $derived<HistoryMessageEditMode>(
    composerManagementMode.type === 'editing' ? composerManagementMode : { type: 'idle' },
  );
  let queueManagementMode = $derived<QueueManagementMode>(
    composerManagementMode.type === 'managing' ? composerManagementMode : { type: 'idle' },
  );
  $effect(() => {
    if (composerManagementMode.type !== 'idle' && composerManagementMode.threadId !== activeSessionId)
      composerManagementMode = { type: 'idle' };
  });

  function getDraftBeforeEdit() {
    return composerManagementMode.type === 'idle'
      ? (inputMethods?.getValue() ?? '')
      : composerManagementMode.previousDraft;
  }

  const queue = createConversationQueueEditor({
    bridge, getActiveSessionId, getSession, getMessagesContainer, getDraftBeforeEdit, conversationScroll,
    getInputMethods: () => inputMethods,
    getMode: () => queueManagementMode,
    setMode: (mode) => (composerManagementMode = mode),
  });

  function handleEditUserMessage(beforeTurnId: string, content: string, bubble: HTMLElement) {
    const threadId = activeSessionId;
    if (!threadId || session?.agentTurnRunning) return;
    if (
      isCurrentHistoryMessageEdit(historyMessageEditMode, {
        threadId,
        beforeTurnId,
      })
    ) {
      handleCancelHistoryMessageEdit();
      return;
    }
    conversationScroll.preserveElementPosition(bubble, () => {
      composerManagementMode = startHistoryMessageEdit(
        historyMessageEditMode,
        { threadId, beforeTurnId, originalContent: content },
        getDraftBeforeEdit(),
      );
      inputMethods?.setValue(content, 'resize');
    }, 'history-edit-open');
  }

  function handleCancelHistoryMessageEdit() {
    if (historyMessageEditMode.type !== 'editing') return;
    const { previousDraft } = historyMessageEditMode;
    conversationScroll.preserveElementPosition(historyEditBubble(), () => {
      composerManagementMode = { type: 'idle' };
      inputMethods?.setValue(previousDraft, 'resize');
    }, 'history-edit-close');
  }

  function historyEditBubble() {
    return messagesContainer?.querySelector<HTMLElement>('[data-history-edit-target="true"]') ?? null;
  }

  function locateHistoryMessageEdit() {
    void conversationScroll.centerElement(historyEditBubble());
  }

  async function handleComposerSend(
    submission: Parameters<typeof conversationSubmission.send>[0],
    options?: Parameters<typeof conversationSubmission.send>[1],
  ) {
    if (session && !allowsDirectInput(session.sessionItem)) return false;
    const queueEdit = queueManagementMode;
    if (queueEdit.type === 'managing') {
      return queue.submitManagedEdit(queueEdit, submission, options?.delivery ?? 'queue');
    }
    const historyEdit = historyMessageEditMode;
    const target = activeSessionId;
    const accepted = historyEdit.type === 'editing'
      ? await conversationSubmission.send(submission, { mode: 'chat' }, {
          type: 'replace-history', edit: historyEdit,
          onReverted: () => finishHistoryEdit(historyEdit),
        })
      : await conversationSubmission.send(submission, options);
    if (accepted) onAccepted(target);
    if (
      accepted && target && activeSessionId === target && session?.agentTurnRunning &&
      historyEdit.type === 'idle' && (options?.delivery ?? 'queue') === 'queue'
    ) {
      await queue.refresh(target).catch((error) => {
        console.error('Failed to refresh queued conversation turns', safeErrorKind(error));
      });
      await conversationScroll.scrollToBottom();
    }
    return accepted;
  }

  function finishHistoryEdit(edit: EditingHistoryMessage) {
    if (edit !== composerManagementMode || activeSessionId !== edit.threadId) return false;
    composerManagementMode = { type: 'idle' };
    return true;
  }

  $effect(() => {
    const preview = mockFailure;
    if (preview?.type !== 'composer' || !inputMethods) return;

    function submitEdit(text: string) {
      void handleComposerSend({ text, input: [{ type: 'text', text }] });
    }

    // 等目标会话的编辑器和数据挂载，再运行一次与用户操作相同的处理函数。
    switch (preview.failure) {
      case 'edit-queue': {
        const entry = queue.entriesFor(preview.threadId)[0];
        if (!entry) return;
        untrack(() => {
          mockChatFailure.clear(preview);
          const text = m.mock_composer_edit_queue_draft();
          queue.startQueueManagement(entry, text);
          submitEdit(text);
        });
        break;
      }
      case 'continue':
      case 'interrupt':
        untrack(() => {
          mockChatFailure.clear(preview);
          void (preview.failure === 'continue'
            ? conversationSubmission.continueGeneration()
            : conversationSubmission.interrupt());
        });
        break;
    }
  });

  return {
    submission: conversationSubmission,
    get failure() { return composerFailure; },
    queue,
    get queueManagementMode() { return queueManagementMode; },
    get historyMessageEditMode() { return historyMessageEditMode; },
    get inputMethods() { return inputMethods; },
    set inputMethods(value: QueueManagementComposerMethods | null) { inputMethods = value; },
    get quoteHandler() {
      return session && allowsDirectInput(session.sessionItem) &&
        historyMessageEditMode.type === 'idle' && queueManagementMode.type === 'idle'
        ? inputMethods?.appendQuote
        : undefined;
    },
    handleEditUserMessage,
    handleCancelHistoryMessageEdit,
    locateHistoryMessageEdit,
    handleComposerSend,
  };
}

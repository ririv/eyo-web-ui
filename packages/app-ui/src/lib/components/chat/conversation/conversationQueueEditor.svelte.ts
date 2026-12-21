import { untrack } from 'svelte';
import type { QueuedConversationTurn } from '@ririv/codex-api-adapter';
import { safeErrorKind } from '@ririv/shared-kit';
import type { BridgeClient } from '$lib/appServer';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import type { SessionStatePayload } from '$lib/types';
import * as m from '$lib/paraglide/messages.js';
import {
  conversationQueueRefreshKey,
  createConversationQueue,
  queuedConversationTurnText,
  type QueueManagementComposerMethods,
  type QueueManagementMode,
} from './conversationQueue.svelte';
import type {
  ComposerSubmission,
  ConversationDeliveryMode,
  ConversationSendFailure,
} from './conversationSubmission.svelte';
import type { createConversationScroll } from './conversationScroll.svelte';

type ActiveQueueEdit = Extract<QueueManagementMode, { type: 'managing' }>;
type Dependencies = {
  bridge: BridgeClient;
  getActiveSessionId: () => string | null;
  getSession: () => SessionStatePayload | null;
  getMessagesContainer: () => HTMLDivElement | undefined;
  getInputMethods: () => QueueManagementComposerMethods | null;
  getDraftBeforeEdit: () => string;
  getMode: () => QueueManagementMode;
  setMode: (mode: QueueManagementMode) => void;
  conversationScroll: Pick<ReturnType<typeof createConversationScroll>, 'preserveElementPosition'>;
};

/** 管理排队编辑与重试；输入模式仍由输入栏控制器统一持有。 */
export function createConversationQueueEditor({
  bridge, getActiveSessionId, getSession, getMessagesContainer, getInputMethods, getDraftBeforeEdit,
  getMode, setMode, conversationScroll,
}: Dependencies) {
  const activeSessionId = $derived(getActiveSessionId());
  const session = $derived(getSession());
  const queueManagementMode = $derived(getMode());
  const messagesContainer = $derived(getMessagesContainer());
  const inputMethods = $derived(getInputMethods());
  const conversationQueue = createConversationQueue(bridge);
  let queueRefreshKey = $derived(
    conversationQueueRefreshKey(activeSessionId, session?.agentTurnRunning, session?.currentTurnId),
  );

  let queueEditFailure = $state.raw<{
    target: ActiveQueueEdit;
    failure: ConversationSendFailure;
  } | null>(null);
  const pendingSteeredQueueCleanup = new Set<string>();
  function steeredQueueKey(edit: ActiveQueueEdit) {
    return JSON.stringify([edit.threadId, edit.queuedSubmissionId]);
  }
  function failQueueEdit(target: ActiveQueueEdit, failure: ConversationSendFailure) {
    if (target === queueManagementMode && target.threadId === activeSessionId) {
      queueEditFailure = { target, failure };
    }
  }
  function startQueueManagement(entry: QueuedConversationTurn, draft = queuedConversationTurnText(entry)) {
    if (!activeSessionId) return;
    const previousDraft = getDraftBeforeEdit();
    setMode({
      type: 'managing',
      threadId: activeSessionId,
      queuedSubmissionId: entry.id,
      previousDraft,
      retainedInput: entry.input.filter((input) => input.type !== 'text'),
    });
    inputMethods?.setValue(draft);
  }

  function manageQueuedConversationTurn(entry: QueuedConversationTurn) {
    if (queueManagementMode.type === 'idle') {
      const anchor =
        messagesContainer?.querySelector<HTMLElement>('[data-conversation-queue-anchor]') ?? null;
      conversationScroll.preserveElementPosition(
        anchor,
        () => startQueueManagement(entry),
        'local-update',
      );
      return;
    }
    void inputMethods?.selectQueuedConversationTurn(entry);
  }

  function closeQueueManagement() {
    if (queueManagementMode.type !== 'managing') return;
    const { previousDraft } = queueManagementMode;
    const anchor =
      messagesContainer?.querySelector<HTMLElement>('[data-conversation-queue-anchor]') ?? null;
    conversationScroll.preserveElementPosition(
      anchor,
      () => {
        setMode({ type: 'idle' });
        inputMethods?.setValue(previousDraft);
      },
      'local-update',
    );
  }

  async function handleSelectQueuedConversationTurn(
    entry: QueuedConversationTurn,
    submission: ComposerSubmission,
  ) {
    const edit = queueManagementMode;
    if (edit.type !== 'managing' || edit.threadId !== activeSessionId) return false;
    if (pendingSteeredQueueCleanup.has(steeredQueueKey(edit))) return false;
    if (entry.id === edit.queuedSubmissionId) return true;
    queueEditFailure = null;
    try {
      await conversationQueue.update(edit.threadId, edit.queuedSubmissionId, [
        ...submission.input,
        ...edit.retainedInput,
      ]);
      if (edit !== queueManagementMode || activeSessionId !== edit.threadId) return false;
      setMode({
        type: 'managing',
        threadId: edit.threadId,
        queuedSubmissionId: entry.id,
        previousDraft: edit.previousDraft,
        retainedInput: entry.input.filter((input) => input.type !== 'text'),
      });
      inputMethods?.setValue(queuedConversationTurnText(entry));
      return true;
    } catch (error) {
      console.error('Failed to switch managed queued conversation turn', safeErrorKind(error));
      failQueueEdit(edit, {
        type: 'edit-action',
        message: m.chat_queue_edit_failed(),
        retry: async () => {
          if (edit === queueManagementMode && edit.threadId === activeSessionId) {
            await inputMethods?.selectQueuedConversationTurn(entry);
          }
        },
      });
      return false;
    }
  }

  async function submitManagedEdit(
    queueEdit: ActiveQueueEdit,
    submission: ComposerSubmission,
    delivery: ConversationDeliveryMode,
  ) {
    if (activeSessionId !== queueEdit.threadId) return false;
    queueEditFailure = null;
    try {
      const nextInput = [...submission.input, ...queueEdit.retainedInput];
      const cleanupKey = steeredQueueKey(queueEdit);
      if (pendingSteeredQueueCleanup.has(cleanupKey)) {
        return finishSteeredQueueEdit(queueEdit);
      }
      if (delivery === 'steer') {
        if (!session?.agentTurnRunning || !session.currentTurnId) return false;
        await bridge.steerConversationTurn({
          threadId: queueEdit.threadId,
          expectedTurnId: session.currentTurnId,
          input: nextInput,
        });
        pendingSteeredQueueCleanup.add(cleanupKey);
        return finishSteeredQueueEdit(queueEdit);
      } else {
        await conversationQueue.update(
          queueEdit.threadId,
          queueEdit.queuedSubmissionId,
          nextInput,
        );
      }
      if (queueEdit === queueManagementMode && activeSessionId === queueEdit.threadId) {
        closeQueueManagement();
      }
      return true;
    } catch (error) {
      console.error('Failed to edit queued conversation turn', safeErrorKind(error));
      failQueueEdit(queueEdit, { type: 'draft', message: m.chat_queue_edit_failed(), delivery });
      return false;
    }
  }

  async function finishSteeredQueueEdit(edit: ActiveQueueEdit) {
    try {
      await conversationQueue.remove(edit.threadId, edit.queuedSubmissionId);
      pendingSteeredQueueCleanup.delete(steeredQueueKey(edit));
      if (edit === queueManagementMode && activeSessionId === edit.threadId) closeQueueManagement();
      return true;
    } catch (error) {
      console.error('已补充到当前任务，但未能移除排队消息', safeErrorKind(error));
      failQueueEdit(edit, {
        type: 'edit-action',
        message: m.chat_queue_remove_failed(),
        // 当前任务已收到内容，再试只清理队列，不能重复补充。
        retry: async () => { await finishSteeredQueueEdit(edit); },
      });
      return false;
    }
  }

  async function handleRemoveQueuedConversationTurn(queuedSubmissionId: string) {
    if (!activeSessionId) return;
    try {
      const removed = await conversationQueue.remove(activeSessionId, queuedSubmissionId);
      if (
        removed &&
        queueManagementMode.type === 'managing' &&
        queueManagementMode.queuedSubmissionId === queuedSubmissionId
      ) {
        const remainingEntries = conversationQueue.entriesFor(activeSessionId);
        const nextEntry = remainingEntries[0];
        if (nextEntry) {
          startQueueManagement(nextEntry);
        } else {
          closeQueueManagement();
        }
      }
    } catch (error) {
      console.error('Failed to remove queued conversation turn', safeErrorKind(error));
      sharedMessageStore.error(m.chat_queue_remove_failed());
    }
  }

  async function handleSteerQueuedConversationTurn(entry: QueuedConversationTurn) {
    if (!activeSessionId || !session?.agentTurnRunning || !session.currentTurnId) return;
    try {
      await bridge.steerConversationTurn({
        threadId: activeSessionId,
        expectedTurnId: session.currentTurnId,
        input: entry.input,
      });
      await handleRemoveQueuedConversationTurn(entry.id);
    } catch (error) {
      console.error('Failed to steer queued conversation turn', safeErrorKind(error));
      sharedMessageStore.error(m.chat_queue_steer_failed());
    }
  }

  async function handleReorderQueuedConversationTurns(queuedSubmissionIds: string[]) {
    if (!activeSessionId) return;
    try {
      await conversationQueue.reorder(activeSessionId, queuedSubmissionIds);
    } catch (error) {
      console.error('Failed to reorder queued conversation turns', safeErrorKind(error));
      sharedMessageStore.error(m.chat_queue_reorder_failed());
    }
  }

  $effect(() => {
    if (queueManagementMode.type !== 'managing' || !activeSessionId) return;
    const queuedSubmissionId = queueManagementMode.queuedSubmissionId;
    const entryStillQueued = conversationQueue
      .entriesFor(activeSessionId)
      .some((entry) => entry.id === queuedSubmissionId);
    if (!entryStillQueued && conversationQueue.state.type === 'ready') {
      const nextEntry = conversationQueue.entriesFor(activeSessionId)[0];
      if (nextEntry) {
        startQueueManagement(nextEntry);
      } else {
        closeQueueManagement();
      }
    }
  });

  $effect(() => {
    const refreshKey = queueRefreshKey;
    const threadId = activeSessionId;
    // 只在会话或轮次边界刷新；流式消息会替换 session 对象，但不应重复请求队列。
    if (!refreshKey || !threadId) {
      conversationQueue.clear();
      return;
    }
    // 队列自身状态不应成为刷新触发条件，否则 loading/ready 会反复触发该 effect。
    void untrack(() => conversationQueue.refresh(threadId)).catch((error) => {
      console.error('Failed to load queued conversation turns', safeErrorKind(error));
    });
  });

  function removeManagedQueuedConversationTurn() {
    if (queueManagementMode.type !== 'managing') return;
    void handleRemoveQueuedConversationTurn(queueManagementMode.queuedSubmissionId);
  }

  return {
    get failure() {
      return queueEditFailure?.target === queueManagementMode ? queueEditFailure.failure : null;
    },
    get queuedTurns() { return conversationQueue.entriesFor(activeSessionId ?? ''); },
    get activeQueuedSubmissionId() {
      return queueManagementMode.type === 'managing' ? queueManagementMode.queuedSubmissionId : null;
    },
    entriesFor: conversationQueue.entriesFor,
    refresh: conversationQueue.refresh,
    startQueueManagement,
    closeQueueManagement,
    manageQueuedConversationTurn,
    submitManagedEdit,
    handleSelectQueuedConversationTurn,
    handleRemoveQueuedConversationTurn,
    removeManagedQueuedConversationTurn,
    handleSteerQueuedConversationTurn,
    handleReorderQueuedConversationTurns,
  };
}

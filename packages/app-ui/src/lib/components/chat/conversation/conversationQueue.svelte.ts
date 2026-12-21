import type { QueuedConversationTurn, ComposerInput } from '@ririv/codex-api-adapter';
import type { BridgeClient } from '$lib/appServer';
import type { ComposerMethods } from './historyMessageEdit';

export type QueueManagementComposerMethods = ComposerMethods & {
  appendQuote: (text: string) => void;
  selectQueuedConversationTurn: (entry: QueuedConversationTurn) => Promise<void>;
};

export type ConversationQueueState =
  | { type: 'idle' }
  | { type: 'loading'; threadId: string; entries: QueuedConversationTurn[] }
  | { type: 'ready'; threadId: string; entries: QueuedConversationTurn[] }
  | { type: 'failed'; threadId: string; entries: QueuedConversationTurn[] };

export type QueueManagementMode =
  | { type: 'idle' }
  | {
      type: 'managing';
      threadId: string;
      queuedSubmissionId: string;
      previousDraft: string;
      retainedInput: ComposerInput[];
    };

export function queuedConversationTurnText(turn: QueuedConversationTurn) {
  return turn.input
    .filter((input): input is Extract<ComposerInput, { type: 'text' }> => input.type === 'text')
    .map((input) => input.text)
    .join('\n')
    .trim();
}

export function conversationQueueRefreshKey(
  threadId: string | null,
  agentTurnRunning: boolean | null | undefined,
  currentTurnId: string | null | undefined,
) {
  if (!threadId) return null;
  return JSON.stringify([threadId, agentTurnRunning === true, currentTurnId ?? null]);
}

export function createConversationQueue(bridge: BridgeClient) {
  let state = $state<ConversationQueueState>({ type: 'idle' });
  let refreshRevision = 0;
  let scopeRevision = 0;
  const operations = new Map<string, Promise<void>>();

  // 同一会话按用户操作顺序访问队列，刷新不能越过尚未完成的编辑。
  function enqueue<T>(threadId: string, operation: () => Promise<T>): Promise<T> {
    const pending = (operations.get(threadId) ?? Promise.resolve()).then(operation);
    const settled = pending.then(
      () => undefined,
      () => undefined,
    );
    operations.set(threadId, settled);
    void settled.then(() => {
      if (operations.get(threadId) === settled) operations.delete(threadId);
    });
    return pending;
  }

  function isCurrent(threadId: string, revision: number) {
    return revision === scopeRevision && state.type !== 'idle' && state.threadId === threadId;
  }

  function entriesFor(threadId: string) {
    return state.type !== 'idle' && state.threadId === threadId ? state.entries : [];
  }

  async function refresh(threadId: string) {
    if (state.type === 'idle' || state.threadId !== threadId) scopeRevision += 1;
    const revision = ++refreshRevision;
    state = { type: 'loading', threadId, entries: entriesFor(threadId) };
    try {
      const entries = await enqueue(threadId, () => bridge.listQueuedConversationTurns(threadId));
      if (revision !== refreshRevision) return;
      state = { type: 'ready', threadId, entries };
    } catch (error) {
      if (revision !== refreshRevision) return;
      state = { type: 'failed', threadId, entries: entriesFor(threadId) };
      throw error;
    }
  }

  async function remove(threadId: string, queuedSubmissionId: string) {
    const scope = scopeRevision;
    const response = await enqueue(threadId, () =>
      bridge.deleteQueuedConversationTurn(threadId, queuedSubmissionId),
    );
    if (!response.deleted) return false;
    if (!isCurrent(threadId, scope)) return true;
    state = {
      type: 'ready',
      threadId,
      entries: entriesFor(threadId).filter((entry) => entry.id !== queuedSubmissionId),
    };
    return true;
  }

  async function update(threadId: string, queuedSubmissionId: string, input: ComposerInput[]) {
    const scope = scopeRevision;
    const updated = await enqueue(threadId, () =>
      bridge.updateQueuedConversationTurn(threadId, queuedSubmissionId, input),
    );
    if (!isCurrent(threadId, scope)) return updated;
    state = {
      type: 'ready',
      threadId,
      entries: entriesFor(threadId).map((entry) =>
        entry.id === queuedSubmissionId ? updated : entry,
      ),
    };
    return updated;
  }

  async function reorder(threadId: string, queuedSubmissionIds: string[]) {
    const scope = scopeRevision;
    await enqueue(threadId, () =>
      bridge.reorderQueuedConversationTurns(threadId, queuedSubmissionIds),
    );
    if (!isCurrent(threadId, scope)) return;
    const entriesById = new Map(entriesFor(threadId).map((entry) => [entry.id, entry]));
    const reorderedEntries = queuedSubmissionIds.map((id) => {
      const entry = entriesById.get(id);
      if (!entry) throw new Error(`Unknown queued submission after reorder: ${id}`);
      return entry;
    });
    state = {
      type: 'ready',
      threadId,
      entries: reorderedEntries,
    };
  }

  function clear() {
    scopeRevision += 1;
    refreshRevision += 1;
    state = { type: 'idle' };
  }

  return {
    get state() {
      return state;
    },
    entriesFor,
    refresh,
    remove,
    update,
    reorder,
    clear,
  };
}

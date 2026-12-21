import type { PendingUserInput, PendingInteraction } from '@ririv/agent-ui';
import type { RuntimeRenderEvent, SessionStatePayload, SessionSnapshot } from '$lib/types';
import { enqueueInteraction, interactionId, removeInteraction } from '$lib/interactions';
import { RuntimeRenderEventType } from '$lib/types';
import type { AppServerThread, AppServerTurn } from '@ririv/codex-api';
import { upsertRuntimeRenderEvent } from './session-turns';
import type { createSubagentIndex } from './subagent-index';
import type { SessionPublication } from './state-publication';
import type { createThreadSelection } from '$lib/navigation/threadSelection.svelte';

export type BridgeRuntimeClient = {
  navigation: Pick<ReturnType<typeof createThreadSelection>, 'activeThreadId'>;
  notify: (state: SessionSnapshot) => void;
  replaceState: (state: SessionSnapshot, publication: SessionPublication) => void;
  applyTurns: (payload: {
    threadId: string;
    turns: AppServerTurn[];
    nextCursor: string | null;
    hasMoreHistory: boolean;
  }) => void;
  bootstrap: () => Promise<SessionSnapshot>;
  reconcileOnForeground: () => Promise<void>;
  rpc: <TResponse = unknown>(
    method: string,
    params?: Record<string, unknown>,
  ) => Promise<TResponse>;
  applyResumedThreadStatus: (threadId: string, status: AppServerThread['status']) => void;
  refreshThreadTurns: (threadId: string) => Promise<unknown>;
  refreshBackgroundTerminals: (threadId: string) => Promise<void>;
  subagents: ReturnType<typeof createSubagentIndex>;
  upsertSessionItem: BaseClientSessionMutations['upsertSessionItem'];
  removeSession: BaseClientSessionMutations['removeSession'];
  sessionDeleted: (threadId: string) => void;
  projectsChanged: () => void;
  updateSessionProject: (threadId: string, projectId: string | null) => void;
  updateSessionTitle: BaseClientSessionMutations['updateSessionTitle'];
  sessionSnapshot: SessionSnapshot | null;
  getSessionSnapshot: () => SessionSnapshot | null;
};

type BaseClientSessionMutations = {
  upsertSessionItem: (item: SessionStatePayload['sessionItem']) => void;
  removeSession: (threadId: string) => void;
  updateSessionTitle: (threadId: string, title: string) => void;
};

// 每个页面只有一个根客户端；具体会话始终由 threadId 寻址。
export let rootClient: BridgeRuntimeClient | null = null;

export function setRootClient(client: BridgeRuntimeClient | null) {
  rootClient = client;
}

export function withRootClient(callback: (client: BridgeRuntimeClient) => void) {
  if (rootClient) callback(rootClient);
}

export function enqueuePendingInteraction(threadId: string, request: PendingInteraction) {
  updateInteractionQueue(threadId, (queue) => enqueueInteraction(queue, request));
}

export function hasPendingInteraction(threadId: string, type: PendingInteraction['type'], id: string) {
  return rootClient?.getSessionSnapshot()?.[threadId]?.pendingInteractions.some(
    (entry) => entry.type === type && interactionId(entry) === id,
  ) ?? false;
}

export function clearPendingInteraction(
  threadId: string,
  type: PendingInteraction['type'],
  id: string,
) {
  updateInteractionQueue(threadId, (queue) => removeInteraction(queue, type, id));
}

function updateInteractionQueue(
  threadId: string,
  update: (queue: PendingInteraction[]) => PendingInteraction[],
) {
  withRootClient((client) => {
    const state = client.getSessionSnapshot();
    const session = state?.[threadId];
    if (!state || !session) return;
    client.replaceState({
      ...state,
      [threadId]: {
        ...session,
        pendingInteractions: update(session.pendingInteractions),
      },
    }, { type: 'sessions', threadIds: [threadId] });
  });
}
export function recordPendingUserInput(threadId: string, turnId: string, pending: PendingUserInput) {
  const event: RuntimeRenderEvent = {
    type: RuntimeRenderEventType.RequestUserInput,
    data: { ...pending, state: { type: 'pending' } },
    placement: { type: 'beforeFinalReply', turnId },
  };
  withRootClient((client) => {
    const state = client.getSessionSnapshot();
    const session = state?.[threadId];
    if (!state || !session) return;
    client.replaceState({
      ...state,
      [threadId]: {
        ...session,
        pendingInteractions: enqueueInteraction(session.pendingInteractions, {
          type: 'userInput',
          value: pending,
        }),
        runtimeRenderEvents: upsertRuntimeRenderEvent(session.runtimeRenderEvents, event),
      },
    }, { type: 'sessions', threadIds: [threadId] });
  });
}

export function resolveUserInputRequest(
  threadId: string,
  itemId: string,
  resolution: 'answered' | 'cancelled',
  answers: Record<string, string[]>,
) {
  withRootClient((client) => {
    const state = client.getSessionSnapshot();
    const session = state?.[threadId];
    if (!state || !session) return;
    const current = session.runtimeRenderEvents.find(
      (event) => event.type === RuntimeRenderEventType.RequestUserInput && event.data.id === itemId,
    );
    if (!current || current.type !== RuntimeRenderEventType.RequestUserInput) return;
    client.replaceState({
      ...state,
      [threadId]: {
        ...session,
        pendingInteractions: removeInteraction(session.pendingInteractions, 'userInput', itemId),
        runtimeRenderEvents: upsertRuntimeRenderEvent(session.runtimeRenderEvents, {
          ...current,
          data: {
            ...current.data,
            state: resolution === 'answered' ? { type: 'answered', answers } : { type: 'cancelled' },
          },
        }),
      },
    }, { type: 'sessions', threadIds: [threadId] });
  });
}

export function clearPendingApproval(threadId: string, approvalId: string) {
  clearPendingInteraction(threadId, 'approval', approvalId);
}

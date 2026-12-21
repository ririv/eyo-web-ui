import type { SessionStatePayload } from '$lib/types';
import type { BridgeRuntimeClient } from '../root-client';
import { replaceClientSessions } from '../state-publication';

type SessionUpdater = (session: SessionStatePayload) => SessionStatePayload;
export type UpdateConversationSession = (threadId: string, updater: SessionUpdater) => void;
type FrameEffect = (updateSession: UpdateConversationSession) => void;

export type ConversationFrameBatcher = ReturnType<typeof createConversationFrameBatcher>;

/** 按接收顺序处理同一帧的会话事件，只发布处理后的状态。 */
export function createConversationFrameBatcher(options: {
  getClient: () => Pick<BridgeRuntimeClient, 'getSessionSnapshot' | 'replaceState'> | null;
  requestFrame: (callback: FrameRequestCallback) => number;
  cancelFrame: (handle: number) => void;
}) {
  let pending: FrameEffect[] = [];
  let pendingFrame: number | null = null;

  function publish() {
    const effects = pending;
    pending = [];
    pendingFrame = null;
    if (effects.length === 0) return;

    const client = options.getClient();
    const state = client?.getSessionSnapshot();
    if (!client || !state) return;

    const updates = new Map<string, SessionStatePayload>();
    const updateSession: UpdateConversationSession = (threadId, updater) => {
      const currentSession = updates.get(threadId) ?? state[threadId];
      if (currentSession) updates.set(threadId, updater(currentSession));
    };
    for (const effect of effects) effect(updateSession);

    // 本地增量已经基于当前快照应用，不应再次按启动快照合并所有会话。
    replaceClientSessions(client, state, [...updates]);
  }

  function queueEffect(effect: FrameEffect) {
    pending.push(effect);
    pendingFrame ??= options.requestFrame(publish);
  }

  function queue(threadId: string, updater: SessionUpdater) {
    queueEffect((updateSession) => updateSession(threadId, updater));
  }

  function flush() {
    if (pendingFrame !== null) options.cancelFrame(pendingFrame);
    publish();
  }

  return { queue, queueEffect, flush };
}

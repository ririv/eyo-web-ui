import { describe, expect, it, vi } from 'vitest';
import type { SessionSnapshot } from '$lib/types';
import type { BridgeRuntimeClient } from '../root-client';
import { createConversationFrameBatcher } from './conversationFrameBatcher';
import type { SessionPublication } from '../state-publication';

function createHarness() {
  const otherSession = { revision: 0 };
  let state = {
    thread: { revision: 0 },
    other: otherSession,
  } as unknown as SessionSnapshot;
  let frameCallback: FrameRequestCallback | null = null;
  const replaceState = vi.fn((nextState: SessionSnapshot, _publication: SessionPublication) => {
    state = nextState;
  });
  const client = {
    getSessionSnapshot: () => state,
    replaceState,
  } as unknown as BridgeRuntimeClient;
  const cancelFrame = vi.fn();
  const batcher = createConversationFrameBatcher({
    getClient: () => client,
    requestFrame: (callback) => {
      frameCallback = callback;
      return 7;
    },
    cancelFrame,
  });

  return {
    batcher,
    cancelFrame,
    replaceState,
    otherSession,
    publishFrame: () => {
      const callback = frameCallback;
      frameCallback = null;
      callback?.(0);
    },
    state: () => state,
  };
}

describe('ConversationFrameBatcher', () => {
  it('同一帧内多个更新只发布一次', () => {
    const harness = createHarness();
    harness.batcher.queue('thread', (session) => ({ ...session, revision: 1 }));
    harness.batcher.queue('thread', (session) => ({
      ...session,
      revision: (session as unknown as { revision: number }).revision + 1,
    }));

    expect(harness.replaceState).not.toHaveBeenCalled();
    harness.publishFrame();

    expect(harness.replaceState).toHaveBeenCalledTimes(1);
    expect(harness.replaceState.mock.calls[0][1]).toEqual({ type: 'sessions', threadIds: ['thread'] });
    expect(harness.state().other).toBe(harness.otherSession);
    expect((harness.state().thread as unknown as { revision: number }).revision).toBe(2);
  });

  it('同一帧只上报真正改变的会话，忽略不变和已经不存在的会话', () => {
    const harness = createHarness();
    harness.batcher.queue('missing', () => { throw new Error('不应更新不存在的会话'); });
    harness.batcher.queue('other', (session) => session);
    harness.batcher.queue('thread', (session) => ({ ...session, revision: 1 }));
    harness.publishFrame();
    expect(harness.replaceState.mock.calls[0][1]).toEqual({ type: 'sessions', threadIds: ['thread'] });

    harness.batcher.queue('thread', (session) => session);
    harness.publishFrame();
    expect(harness.replaceState).toHaveBeenCalledTimes(1);
  });

  it('同步 flush 保持后续生命周期通知的先后顺序', () => {
    const harness = createHarness();
    harness.batcher.queue('thread', (session) => ({ ...session, revision: 1 }));

    harness.batcher.flush();

    expect(harness.cancelFrame).toHaveBeenCalledWith(7);
    expect(harness.replaceState).toHaveBeenCalledTimes(1);
    expect((harness.state().thread as unknown as { revision: number }).revision).toBe(1);
  });
});

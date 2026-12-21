// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppServerThreadItem } from '@ririv/codex-api';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';
import type { SessionSnapshot } from '$lib/types';
import { setRootClient } from '../root-client';
import { handleConversationNotification } from './conversation';

vi.mock('$lib/stores/serverRetryStore.svelte', () => ({
  serverRetryStore: { clearTurn: vi.fn() },
}));

const threadId = 'mock-running-thread-id';
let state: SessionSnapshot;
const first = { path: 'first.py', kind: { type: 'add' as const }, diff: 'first version' };
const second = { path: 'second.py', kind: { type: 'add' as const }, diff: 'second version' };
const item: Extract<AppServerThreadItem, { type: 'fileChange' }> = {
  type: 'fileChange',
  id: 'streaming-patch',
  status: 'inProgress',
  changes: [],
};

function send(method: string, params: Record<string, unknown>) {
  handleConversationNotification(method, {
    threadId,
    turnId: state[threadId].currentTurnId,
    itemId: item.id,
    ...params,
  });
}

function currentItem() {
  return state[threadId].turns
    .flatMap((turn) => turn.items)
    .find((entry) => entry.id === item.id);
}

beforeEach(() => {
  vi.useFakeTimers();
  state = createInitialMockState().sessions;
  setRootClient({
    navigation: { activeThreadId: null },
    replaceState: (next) => {
      state = next;
    },
    getSessionSnapshot: () => state,
    notify: (next) => {
      state = next;
    },
    sessionSnapshot: null,
    applyTurns: vi.fn(),
    bootstrap: vi.fn(),
    reconcileOnForeground: vi.fn(),
    rpc: vi.fn(),
    applyResumedThreadStatus: vi.fn(),
    refreshThreadTurns: vi.fn(),
    refreshBackgroundTerminals: vi.fn().mockResolvedValue(undefined),
    subagents: { ancestors: vi.fn(), discover: vi.fn(), ensure: vi.fn(), refresh: vi.fn() },
    upsertSessionItem: vi.fn(),
    removeSession: vi.fn(),
    sessionDeleted: vi.fn(),
    projectsChanged: vi.fn(),
    updateSessionProject: vi.fn(),
    updateSessionTitle: vi.fn(),
  });
});

afterEach(() => {
  setRootClient(null);
  vi.runAllTimers();
  vi.useRealTimers();
});

describe('结构化补丁快照', () => {
  it('更新完整 changes，而不是追加上一份补丁', () => {
    send('item/started', { item });
    send('item/fileChange/patchUpdated', { changes: [first] });
    send('item/fileChange/patchUpdated', { changes: [second] });
    vi.advanceTimersToNextFrame();
    expect(currentItem()).toEqual({ ...item, changes: [second] });
  });

  it('条目尚未开始时缓存快照，开始后只消费一次，最终条目保持权威', () => {
    send('item/fileChange/patchUpdated', { changes: [first] });
    send('item/started', { item });
    vi.advanceTimersToNextFrame();
    expect(currentItem()).toEqual({ ...item, changes: [first] });
    const completed = { ...item, status: 'completed', changes: [second] };
    send('item/completed', { item: completed });
    vi.advanceTimersToNextFrame();
    expect(currentItem()).toEqual(completed);
  });

  it('完成先于开始到达时，不用旧快照覆盖最终结果', () => {
    send('item/fileChange/patchUpdated', { changes: [first] });
    const completed = { ...item, status: 'completed', changes: [second] };
    send('item/completed', { item: completed });
    vi.advanceTimersToNextFrame();
    expect(currentItem()).toEqual(completed);
  });
});

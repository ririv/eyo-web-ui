import { afterEach, describe, expect, it, vi } from 'vitest';
import { setRootClient, type BridgeRuntimeClient } from './root-client';
import { pendingApprovals, pendingUserInputs, pendingElicitations, pendingKey } from './pending';
import { reconcilePendingInteractions } from './reconcile-interactions';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';
import type { SessionSnapshot } from '$lib/types';

afterEach(() => {
  setRootClient(null);
  pendingApprovals.clear();
  pendingUserInputs.clear();
  pendingElicitations.clear();
});

function setup() {
  let state: SessionSnapshot = createInitialMockState().sessions;
  const threadId = 'mock-running-thread-id';
  state[threadId].pendingInteractions.push({
    type: 'userInput',
    value: { id: 'input', questions: [] },
  });
  state[threadId].pendingInteractions.push({
    type: 'approval',
    value: { id: 'approval', kind: 'exec', environment: { type: 'unreported' }, command: 'pwd' },
  });
  pendingUserInputs.set(pendingKey(threadId, 'input'), 'old-input');
  pendingApprovals.set(pendingKey(threadId, 'approval'), {
    id: 'approval',
    kind: 'exec',
    responses: {},
  });
  setRootClient({
    navigation: { activeThreadId: null },
    getSessionSnapshot: () => state,
    replaceState: (next, publication) => {
      expect(publication).toEqual({ type: 'sessions', threadIds: [threadId] });
      state = next;
    },
  } as BridgeRuntimeClient);
  return { threadId, state: () => state[threadId] };
}

describe('重连后的宿主交互核对', () => {
  it('仅清理宿主确认失效的请求，保留有效卡片与内容', async () => {
    const { threadId, state } = setup();
    const approval =
      state().pendingInteractions.find((entry) => entry.type === 'approval')?.value ?? null;
    await reconcilePendingInteractions(async () => ({
      resolved: [{ threadId, requestId: 'old-input' }],
    }));
    expect(
      state().pendingInteractions.find((entry) => entry.type === 'userInput')?.value ?? null,
    ).toBeNull();
    expect(
      state().pendingInteractions.find((entry) => entry.type === 'approval')?.value ?? null,
    ).toBe(approval);
    expect(pendingApprovals.size).toBe(1);
  });

  it('宿主重启后将全部旧请求标记结束', async () => {
    const { state } = setup();
    await reconcilePendingInteractions(async (requests) => ({
      resolved: requests,
    }));
    expect([
      state().pendingInteractions.find((entry) => entry.type === 'approval')?.value ?? null,
      state().pendingInteractions.find((entry) => entry.type === 'userInput')?.value ?? null,
    ]).toEqual([null, null]);
    expect([pendingApprovals.size, pendingUserInputs.size]).toEqual([0, 0]);
  });

  it('查询失败保留原内容并向上传播错误，不推断请求已结束', async () => {
    const { state } = setup();
    const original = state();
    await expect(
      reconcilePendingInteractions(async () => {
        throw new Error('disconnected');
      }),
    ).rejects.toThrow('disconnected');
    expect(state()).toBe(original);
    expect(pendingUserInputs.size).toBe(1);
  });

  it('旧查询结果不能清除等待期间同一 item 的新请求', async () => {
    const { threadId, state } = setup();
    await reconcilePendingInteractions(async () => {
      pendingUserInputs.set(pendingKey(threadId, 'input'), 'new-input');
      return { resolved: [{ threadId, requestId: 'old-input' }] };
    });
    expect(
      (state().pendingInteractions.find((entry) => entry.type === 'userInput')?.value ?? null)?.id,
    ).toBe('input');
    expect(pendingUserInputs.get(pendingKey(threadId, 'input'))).toBe('new-input');
  });

  it('首次启动无缓存请求时不查询宿主', async () => {
    const check = vi.fn();
    await reconcilePendingInteractions(check);
    expect(check).not.toHaveBeenCalled();
  });
});

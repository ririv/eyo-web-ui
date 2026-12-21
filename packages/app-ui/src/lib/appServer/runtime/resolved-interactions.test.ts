import { afterEach, describe, expect, it, vi } from 'vitest';
import { setRootClient, type BridgeRuntimeClient } from './root-client';
import { pendingApprovals, pendingUserInputs, pendingElicitations, pendingKey } from './pending';
import { resolveServerInteraction } from './resolved-interactions';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';
import { RuntimeRenderEventType } from '$lib/types';

afterEach(() => {
  setRootClient(null);
  pendingApprovals.clear();
  pendingUserInputs.clear();
  pendingElicitations.clear();
});

describe('服务端请求结束通知', () => {
  it('按会话和请求 ID 清理三类卡片，保留其他请求，重复通知无副作用', () => {
    let state = createInitialMockState().sessions;
    const threadId = 'mock-running-thread-id';
    const session = state[threadId];
    session.pendingInteractions.push({
      type: 'approval',
      value: { id: 'approval', kind: 'exec', environment: { type: 'unreported' }, command: 'pwd' },
    });
    session.pendingInteractions.push({
      type: 'userInput',
      value: { id: 'input', questions: [] },
    });
    session.pendingInteractions.push({
      type: 'elicitation',
      value: {
        requestId: 'elicitation',
        serverName: 'test',
        message: 'confirm',
      },
    });
    session.runtimeRenderEvents.push({
      type: RuntimeRenderEventType.RequestUserInput,
      data: { id: 'input', questions: [], state: { type: 'pending' } },
      placement: { type: 'beforeFinalReply', turnId: session.turns[0].id },
    });
    pendingApprovals.set(pendingKey(threadId, 'approval'), { id: 1, kind: 'exec', responses: {} });
    pendingUserInputs.set(pendingKey(threadId, 'input'), 2);
    pendingElicitations.set(pendingKey(threadId, 'elicitation'), 3);
    pendingUserInputs.set(pendingKey('other', 'input'), 2);
    const notify = vi.fn((next) => {
      state = next;
    });
    setRootClient({
      getSessionSnapshot: () => state,
      replaceState: notify,
    } as unknown as BridgeRuntimeClient);
    resolveServerInteraction(threadId, '1');
    expect(notify).not.toHaveBeenCalled();
    resolveServerInteraction(threadId, 1);
    expect(
      state[threadId].pendingInteractions.find((entry) => entry.type === 'approval')
        ?.value ?? null,
    ).toBeNull();
    expect(
      state[threadId].pendingInteractions.find((entry) => entry.type === 'userInput')
        ?.value ?? null,
    ).not.toBeNull();
    resolveServerInteraction(threadId, 2);
    expect(
      state[threadId].pendingInteractions.find((entry) => entry.type === 'userInput')
        ?.value ?? null,
    ).toBeNull();
    expect(state[threadId].runtimeRenderEvents.at(-1)).toMatchObject({
      data: { state: { type: 'resolved' } },
      placement: { type: 'beforeFinalReply', turnId: session.turns[0].id },
    });
    expect(pendingUserInputs.has(pendingKey('other', 'input'))).toBe(true);
    resolveServerInteraction(threadId, 3);
    expect(
      state[threadId].pendingInteractions.find((entry) => entry.type === 'elicitation')
        ?.value ?? null,
    ).toBeNull();
    notify.mockClear();
    resolveServerInteraction(threadId, 3);
    expect(notify).not.toHaveBeenCalled();
  });
});

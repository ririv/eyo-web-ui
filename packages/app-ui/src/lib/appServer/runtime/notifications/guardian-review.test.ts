import { afterEach, expect, it, vi } from 'vitest';
import type {
  AppServerItemGuardianApprovalReviewCompletedNotification,
  AppServerItemGuardianApprovalReviewStartedNotification,
} from '@ririv/codex-api';
import { ChatRenderItemType } from '@ririv/agent-ui';
import type { SessionSnapshot } from '$lib/types';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';
import { setRootClient, type BridgeRuntimeClient } from '../root-client';
import { renderItemsFromSession } from '../session-turns';
import { handleConversationNotification } from './conversation';

vi.mock('$lib/stores/serverRetryStore.svelte', () => ({
  serverRetryStore: { clearTurn: vi.fn() },
}));

afterEach(() => setRootClient(null));

it('无目标条目的审批在原轮次就位，晚到的拒绝更新原记录', () => {
  let state: SessionSnapshot = createInitialMockState().sessions;
  const threadId = 'mock-running-thread-id';
  const session = () => state[threadId];
  const first = session().turns[0];
  const final = {
    type: 'agentMessage',
    id: 'first-final',
    phase: 'final_answer',
    text: '第一轮已完成',
    moderation: null,
    memoryCitation: null,
    delivery: null,
    questions: null,
  } as const;
  const newer = { ...first, id: 'newer-turn', items: [{ ...final, id: 'newer-final' }] };
  session().turns = [newer];
  setRootClient({
    getSessionSnapshot: () => state,
    replaceState: (next) => {
      state = next;
    },
  } as Pick<BridgeRuntimeClient, 'getSessionSnapshot' | 'replaceState'> as BridgeRuntimeClient);
  const started: AppServerItemGuardianApprovalReviewStartedNotification = {
    threadId,
    turnId: first.id,
    startedAtMs: 123,
    reviewId: 'network-review',
    targetItemId: null,
    review: { status: 'inProgress', riskLevel: null, userAuthorization: null, rationale: null },
    action: {
      type: 'networkAccess',
      target: 'https://example.invalid',
      host: 'example.invalid',
      protocol: 'https',
      port: 443,
    },
  };
  handleConversationNotification('item/autoApprovalReview/started', started);
  expect(renderItemsFromSession(session()).map((item) => item.data.id)).toEqual(['newer-final']);

  session().turns = [{ ...first, status: 'completed', items: [...first.items, final] }, newer];
  const completed: AppServerItemGuardianApprovalReviewCompletedNotification = {
    ...started,
    completedAtMs: 456,
    decisionSource: 'agent',
    review: { ...started.review, status: 'denied' },
  };
  handleConversationNotification('item/autoApprovalReview/completed', completed);
  expect(renderItemsFromSession(session()).slice(-3)).toMatchObject([
    { type: ChatRenderItemType.GuardianReview, data: { id: 'network-review', status: 'denied' } },
    { data: { id: 'first-final' } },
    { data: { id: 'newer-final' } },
  ]);
  expect(session().runtimeRenderEvents).toHaveLength(1);
});

import { describe, expect, it, vi } from 'vitest';
import { createInitialMockState } from '../fixtures/initialState';
import { mockPatchFromRenderItems, mockRenderItems } from '../fixtures/renderItems';
import { runMockAction, type MockScenarioContext } from '../scenarios';
import { MockAction } from '../actions';
import { ChatRenderItemType } from '@ririv/agent-ui';

vi.mock('$lib/stores/sharedMessageStore.svelte', () => ({ sharedMessageStore: {} }));
vi.mock('$lib/stores/serverRetryStore.svelte', () => ({ serverRetryStore: {} }));

describe('压缩 Mock 控制', () => {
  it('四个按钮更新同一条提示，终态后可重新运行且保留既有历史', () => {
    const state = createInitialMockState();
    const id = state.view.activeSessionId!;
    const before = mockRenderItems(state.sessions[id]);
    const ctx: MockScenarioContext = {
      getState: () => state,
      updateSession: (patch) => {
        state.sessions = { ...state.sessions, [id]: { ...state.sessions[id], ...patch } };
      },
      update: vi.fn(),
      updateRenderItem: vi.fn(),
      setAccountScenario: vi.fn(),
      toggleAccountScenario: vi.fn(),
      setPluginScenario: vi.fn(),
      setModelLoadingDelay: vi.fn(),
    };
    for (const [action, status] of [
      [MockAction.CompactionStart, 'running'],
      [MockAction.CompactionComplete, 'completed'],
      [MockAction.CompactionStart, 'running'],
      [MockAction.CompactionFail, 'failed'],
      [MockAction.CompactionInterrupt, 'interrupted'],
    ] as const) {
      runMockAction(ctx, action);
      const items = mockRenderItems(state.sessions[id]);
      expect(items.filter((entry) => entry.data.id === 'mock-compaction-state')).toEqual([
        {
          type: ChatRenderItemType.ContextCompaction,
          turnId: 'mock-compaction-turn',
          data: { id: 'mock-compaction-state', status },
        },
      ]);
      expect(items.filter((entry) => entry.data.id !== 'mock-compaction-state')).toEqual(before);
      expect(
        mockRenderItems({ ...state.sessions[id], ...mockPatchFromRenderItems(items) }).filter(
          (entry) => entry.type === ChatRenderItemType.ContextCompaction,
        ),
      ).toEqual(items.filter((entry) => entry.type === ChatRenderItemType.ContextCompaction));
    }
  });
});

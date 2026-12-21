import { type ChatRenderItem } from '@ririv/agent-ui';
import { type SessionStatePayload } from '$lib/types';
import type { MockUiState } from '$lib/bridge/mock/state';
import type { MockAccountScenario } from '../settings/models';
import type { MockPluginScenarioArgs } from '../settings/mcp';
import { mockPatchFromRenderItems, mockRenderItems } from '../fixtures';
import type { MockAction } from '../actions';

export interface MockScenarioContext {
  getState(): MockUiState;
  update(patch: Partial<MockUiState>): void;
  updateSession(patch: Partial<SessionStatePayload>, threadId?: string): void;
  updateRenderItem(itemId: string, updater: (item: ChatRenderItem) => ChatRenderItem): void;
  setAccountScenario(scenario: MockAccountScenario): void;
  toggleAccountScenario(): void;
  setPluginScenario(...args: MockPluginScenarioArgs): void;
  setModelLoadingDelay(delayed: boolean): void;
}

export const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export function activeSession(ctx: MockScenarioContext) {
  const state = ctx.getState();
  const activeId = state.view.activeSessionId;
  if (!activeId) return null;
  const session = state.sessions[activeId];
  if (!session) return null;
  return { activeId, session };
}

export function appendRenderItem(
  ctx: MockScenarioContext,
  item: ChatRenderItem,
  patch: Partial<SessionStatePayload> = {},
) {
  const current = activeSession(ctx);
  if (!current) return;
  ctx.updateSession({
    ...patch,
    ...mockPatchFromRenderItems([...mockRenderItems(current.session), item]),
  });
}

type MockActiveSession = NonNullable<ReturnType<typeof activeSession>>;
type MockScenarioHandler = (
  ctx: MockScenarioContext,
  current: MockActiveSession,
  payload?: unknown,
) => void;
export type MockScenarioEntry = readonly [MockAction, MockScenarioHandler];

export function mockScenarioCases<const T extends MockAction>(
  actions: readonly T[],
  handler: (
    ctx: MockScenarioContext,
    current: MockActiveSession,
    payload: unknown,
    action: T,
  ) => void,
): MockScenarioEntry[] {
  return actions.map((action) => [
    action,
    (ctx, current, payload) => handler(ctx, current, payload, action),
  ]);
}

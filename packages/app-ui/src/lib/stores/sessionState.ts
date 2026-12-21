import type { SessionListItem, SessionStatePayload } from '../types';

export function createSessionState(sessionItem: SessionListItem): SessionStatePayload {
  return {
    sessionItem,
    turns: [],
    turnOverlays: {},
    runtimeRenderEvents: [],
    itemOverlays: {},
    historyCursor: null,
    hasMoreHistory: false,
    pendingInteractions: [],
    activeBackgroundTasks: [],
    agentTurnRunning: false,
    currentTurnId: null,
    currentTurnStartedAtMs: null,
    mcpStartupStatus: null,
    isLoading: false,
  };
}

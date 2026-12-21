import type { SessionSnapshot } from '$lib/types';

/** 独立 Mock 场景的目标，不参与正式客户端快照发布。 */
export type MockUiState = {
  sessions: SessionSnapshot;
  view: { activeSessionId: string | null };
};

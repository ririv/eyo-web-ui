import type { MockUiState } from '$lib/bridge/mock/state';
import { createMockSession } from './session';

/**
 * 侧栏长列表的压力场景。
 *
 * 固定 mock 只有几条会话，列表连滚动都不会触发，长列表才会暴露的问题（每行都挂组件、
 * 整列表随侧栏宽度逐帧重排）在这种规模下量不出来。这里按 URL 参数临时放大会话数，
 * 只为调试，默认不启用。
 */
export const BULK_SESSIONS_QUERY_KEY = 'sessions';

/** 每个工作区分组下挂多少条会话，用来同时放大分组数与单组行数。 */
const SESSIONS_PER_WORKSPACE = 12;

export function readBulkSessionCount(search: string): number {
  const raw = new URLSearchParams(search).get(BULK_SESSIONS_QUERY_KEY);
  if (raw === null) return 0;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(parsed, 2000);
}

export function appendBulkMockSessions(state: MockUiState, count: number): MockUiState {
  if (count <= 0) return state;
  // 会话列表按 cwd 过滤，压测会话必须落在已有工作区里才会出现在侧栏。
  const cwds = [
    ...new Set(
      Object.values(state.sessions)
        .map((session) => session.sessionItem.cwd)
        .filter((cwd): cwd is string => typeof cwd === 'string' && cwd.length > 0),
    ),
  ];
  if (cwds.length === 0) return state;
  const sessions = { ...state.sessions };
  for (let index = 0; index < count; index++) {
    const id = `mock-bulk-${index}`;
    const cwd = cwds[Math.floor(index / SESSIONS_PER_WORKSPACE) % cwds.length]!;
    sessions[id] = createMockSession(
      id,
      `压测会话 ${index + 1} · 标题足够长以触发截断`,
      'Just now',
      [],
      cwd,
      { type: 'root' },
      { type: 'none' },
    );
    if (index === 0) {
      sessions[id].sessionItem.primaryEnvironmentId = 'local';
      sessions[id].sessionItem.title = '本机其他会话';
    } else if (index === 1) {
      sessions[id].sessionItem.primaryEnvironmentId = 'local:termux';
      sessions[id].sessionItem.title = 'Termux 其他会话';
    }
  }
  return { ...state, sessions };
}

import type { NewSessionIntent, SessionListItem } from '$lib/types';

export const LANDING_RECENT_SESSION_LIMIT = 3;

/**
 * 首页最近任务：只取根会话（子代理线程不单独展示）。
 * 选中工作区时只看该工作区的任务；未选择时展示全部最近任务。
 */
export function landingRecentSessions(
  sessions: SessionListItem[],
  intent: NewSessionIntent,
  limit = LANDING_RECENT_SESSION_LIMIT,
): SessionListItem[] {
  return sessions
    .filter((session) => session.parentThreadId === null)
    .filter(
      (session) =>
        intent.type === 'default' ||
        session.projectId === intent.projectId,
    )
    .sort((a, b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime())
    .slice(0, limit);
}

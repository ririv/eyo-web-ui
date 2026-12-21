import { describe, expect, it } from 'vitest';
import type { SessionListItem } from '$lib/types';
import { landingRecentSessions } from './recentSessions';

function session(
  threadId: string,
  lastModified: string,
  parentThreadId: string | null = null,
): SessionListItem {
  return {
    threadId,
    projectId: threadId[0],
    title: threadId,
    lastModified,
    parentThreadId,
    agentNickname: null,
    agentRole: null,
    canAcceptDirectInput: true,
  };
}

describe('landingRecentSessions', () => {
  const sessions = [
    session('a1', '2026-01-01'),
    session('b1', '2026-01-03'),
    session('a2', '2026-01-02'),
    session('child', '2026-01-04', 'a1'),
  ];

  it('未选择工作区时按更新时间展示全部根会话', () => {
    expect(
      landingRecentSessions(sessions, { type: 'default' }).map(
        (item) => item.threadId,
      ),
    ).toEqual(['b1', 'a2', 'a1']);
  });

  it('选择工作区时只展示该工作区的会话并限制数量', () => {
    expect(
      landingRecentSessions(
        sessions,
        { type: 'project', projectId: 'a' },
        1,
      ).map((item) => item.threadId),
    ).toEqual(['a2']);
  });
});

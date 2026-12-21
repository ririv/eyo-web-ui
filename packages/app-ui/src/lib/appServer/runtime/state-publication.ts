import type { SessionStatePayload, SessionSnapshot } from '$lib/types';

/** 全量发布允许增删任意会话；局部发布只改变显式列出的会话。 */
export type SessionPublication =
  | { type: 'snapshot' }
  | { type: 'sessions'; threadIds: readonly string[] };

export const fullSessionPublication = { type: 'snapshot' } as const;

export function replaceClientSessions(
  client: { replaceState: (snapshot: SessionSnapshot, publication: SessionPublication) => void },
  snapshot: SessionSnapshot,
  updates: Iterable<readonly [string, SessionStatePayload]>,
) {
  let sessions: Record<string, SessionStatePayload> | undefined;
  const threadIds: string[] = [];
  for (const [id, update] of updates) {
    if ((sessions ?? snapshot)[id] === update) continue;
    (sessions ??= { ...snapshot })[id] = update;
    threadIds.push(id);
  }
  if (sessions) client.replaceState(sessions, { type: 'sessions', threadIds });
}

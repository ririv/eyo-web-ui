import type { FloatingReplyReadSnapshot } from '$lib/components/agent-viewport/floatingReplyReadState';
import { SessionListView, type SessionOverview, type SessionStatePayload, type SessionSnapshot } from '$lib/types';
import { fullSessionPublication, type SessionPublication } from '$lib/appServer/runtime/state-publication';
import { projectSubagentTrack, type SubagentTrackSession } from '$lib/subagents/subagentTree';

type SessionIndex<T> = Readonly<Record<string, T>>;
type SessionProjection<T> = (session: SessionStatePayload, previous: T | undefined) => T | undefined;

/** 只有投影发生变化才换引用，正文增量不能让无关订阅重复执行。 */
function projectSessions<T>(
  sessions: SessionSnapshot,
  previous: SessionIndex<T>,
  project: SessionProjection<T>,
  publication: SessionPublication,
): SessionIndex<T> {
  let next: Record<string, T> | undefined;
  function apply(id: string, session: SessionStatePayload | undefined) {
    const current = previous[id];
    const value = session === undefined ? undefined : project(session, current);
    if (value === current) return;
    next ??= { ...previous };
    if (value === undefined) delete next[id];
    else next[id] = value;
  }
  if (publication.type === 'sessions') {
    for (const id of publication.threadIds) apply(id, Object.hasOwn(sessions, id) ? sessions[id] : undefined);
  } else {
    for (const id in sessions) apply(id, sessions[id]);
    for (const id in previous) {
      if (!Object.hasOwn(sessions, id)) apply(id, undefined);
    }
  }
  return next ?? previous;
}

const overviewProjection: SessionProjection<SessionOverview> = (session, previous) => {
  const { sessionItem, agentTurnRunning, activeBackgroundTasks, pendingInteractions } = session;
  return previous &&
    previous.sessionItem === sessionItem &&
    previous.agentTurnRunning === agentTurnRunning &&
    previous.activeBackgroundTasks === activeBackgroundTasks &&
    previous.pendingInteractions === pendingInteractions
    ? previous
    : { sessionItem, agentTurnRunning, activeBackgroundTasks, pendingInteractions };
};

const replyReadProjection: SessionProjection<FloatingReplyReadSnapshot> = (session, previous) => {
  const latest = session.turns.at(-1);
  const oldLatest = previous?.turns[0];
  if (previous && previous.isLoading === session.isLoading &&
    oldLatest?.id === latest?.id && oldLatest?.status === latest?.status) return previous;
  return {
    isLoading: session.isLoading,
    turns: latest ? [{ id: latest.id, status: latest.status }] : [],
  };
};

export function createAppPageState(initial: SessionSnapshot) {
  // 客户端已经用不可变快照发布。深层代理会让同一个历史轮次换身份，击穿 WeakMap 缓存。
  let current = $state.raw(initial);
  let sessionOverview = $state.raw(projectSessions(initial, {}, overviewProjection, fullSessionPublication));
  let replyReadSessions = $state.raw(projectSessions(initial, {}, replyReadProjection, fullSessionPublication));
  let subagentTrack = $state.raw(projectSessions<SubagentTrackSession>(initial, {}, projectSubagentTrack, fullSessionPublication));
  let sessionListView = $state<SessionListView>(SessionListView.Tree);

  return {
    get current(): SessionSnapshot { return current; },
    get sessionOverview() { return sessionOverview; },
    get replyReadSessions() { return replyReadSessions; },
    get subagentTrack() { return subagentTrack; },
    get sessionListView() { return sessionListView; },
    setSessionListView(value: SessionListView) {
      sessionListView = value;
    },
    publish(value: SessionSnapshot, publication: SessionPublication) {
      if (value !== current) {
        sessionOverview = projectSessions(value, sessionOverview, overviewProjection, publication);
        replyReadSessions = projectSessions(value, replyReadSessions, replyReadProjection, publication);
        subagentTrack = projectSessions(value, subagentTrack, projectSubagentTrack, publication);
      }
      current = value;
    },
  };
}

export type AppPageState = ReturnType<typeof createAppPageState>;

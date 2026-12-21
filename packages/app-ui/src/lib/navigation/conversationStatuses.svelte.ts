import { sidebarHierarchy } from './sidebarHierarchy';
import type { SessionOverview, SessionOverviewIndex } from '$lib/types';

export type ConversationRowStatus = 'none' | 'running' | 'pending' | 'unread';
type ActiveStatus = Exclude<ConversationRowStatus, 'none'>;
type RunningActivity = { type: 'agent' } | { type: 'terminal'; count: number };
type ConversationBadge =
  | { type: Exclude<ConversationRowStatus, 'running'> }
  | { type: 'running'; activity: RunningActivity };

function runningActivity(session: SessionOverview): RunningActivity | null {
  if (session.agentTurnRunning) return { type: 'agent' };
  const count = session.activeBackgroundTasks.length;
  return count > 0 ? { type: 'terminal', count } : null;
}

/** 侧栏和应用内浮窗共享同一份状态，筛选保留各项事实，行上只显示优先级最高的一项。 */
export function projectConversationStatuses(sessions: SessionOverviewIndex, unreadIds: ReadonlySet<string>) {
  const hierarchy = sidebarHierarchy(Object.values(sessions).map(({ sessionItem }) => sessionItem));
  const empty = () => ({ running: new Set<string>(), pending: new Set<string>(), unread: new Set<string>() });
  const direct = { pending: new Set<string>(), unread: new Set<string>() };
  const rootIdsByStatus = empty();
  const runningById = new Map<string, RunningActivity>();
  function add(id: string, status: ActiveStatus) {
    if (status !== 'running') direct[status].add(id);
    const root = hierarchy.rootIdFor(id);
    if (root !== null) rootIdsByStatus[status].add(root);
    return root;
  }
  function addActivity(id: string, activity: RunningActivity) {
    const current = runningById.get(id);
    if (current?.type === 'agent') return;
    runningById.set(id, current && activity.type === 'terminal'
      ? { type: 'terminal', count: current.count + activity.count }
      : activity);
  }
  for (const [id, session] of Object.entries(sessions)) {
    const activity = runningActivity(session);
    if (activity) {
      const root = add(id, 'running');
      addActivity(id, activity);
      if (root !== null && root !== id) addActivity(root, activity);
    }
    if (session.pendingInteractions.length > 0) add(id, 'pending');
    if (unreadIds.has(id)) add(id, 'unread');
  }
  function badgeFor(id: string): ConversationBadge {
    if (rootIdsByStatus.pending.has(id) || direct.pending.has(id)) return { type: 'pending' };
    const activity = runningById.get(id);
    if (activity) return { type: 'running', activity };
    if (rootIdsByStatus.unread.has(id) || direct.unread.has(id)) return { type: 'unread' };
    return { type: 'none' };
  }
  return {
    rootIdsByStatus,
    badgeFor,
    statusFor: (id: string): ConversationRowStatus => badgeFor(id).type,
  };
}

export type ConversationStatuses = ReturnType<typeof projectConversationStatuses>;

type ObservedStatuses = { running: ReadonlySet<string>; unread: ReadonlySet<string> };

export function observeConversationStatuses(
  previous: ObservedStatuses, sessions: SessionOverviewIndex, selected: string | null,
): ObservedStatuses {
  const active = new Set<string>();
  let changedUnread: Set<string> | undefined;
  for (const [id, session] of Object.entries(sessions)) {
    if (runningActivity(session)) active.add(id);
    else if (id !== selected && previous.running.has(id) && !previous.unread.has(id)) {
      (changedUnread ??= new Set(previous.unread)).add(id);
    }
  }
  for (const id of previous.unread) {
    if (id === selected || !Object.hasOwn(sessions, id)) {
      (changedUnread ??= new Set(previous.unread)).delete(id);
    }
  }
  return { running: active, unread: changedUnread ?? previous.unread };
}

export function createConversationStatuses(
  readSessions: () => SessionOverviewIndex,
  readActiveId: () => string | null,
): () => ConversationStatuses {
  let observed: ObservedStatuses = { running: new Set(), unread: new Set() };
  let unread = $state.raw<ReadonlySet<string>>(observed.unread);
  $effect(() => {
    observed = observeConversationStatuses(observed, readSessions(), readActiveId());
    unread = observed.unread;
  });
  const statuses = $derived(projectConversationStatuses(readSessions(), unread));
  return () => statuses;
}

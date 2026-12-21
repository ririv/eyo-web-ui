import type { SessionListItem, SessionStatePayload } from '../types';

type ThreadIdentity = Pick<SessionStatePayload, 'sessionItem'>;

export type ThreadBreadcrumbItem =
  | { type: 'ancestor'; threadId: string; label: string }
  | { type: 'current'; threadId: string; label: string };

export function readSubagentLabel({ agentNickname, agentRole }: Pick<SessionListItem, 'agentNickname' | 'agentRole'>) {
  return agentNickname || agentRole || null;
}

export function threadDisplayLabel(session: ThreadIdentity): string {
  const item = session.sessionItem;
  if (item.parentThreadId === null) return item.title;
  const label = readSubagentLabel(item);
  if (label !== null) return label;
  throw new Error(`子 Agent ${item.threadId} 缺少名称和角色`);
}

export function buildThreadBreadcrumbs(
  activeThreadId: string,
  sessions: Readonly<Record<string, ThreadIdentity>>,
): ThreadBreadcrumbItem[] {
  const path: ThreadIdentity[] = [];
  const visited = new Set<string>();
  let threadId: string | null = activeThreadId;

  while (threadId !== null) {
    if (visited.has(threadId)) {
      throw new Error(`子 Agent 会话路径存在循环：${threadId}`);
    }
    visited.add(threadId);

    const session: ThreadIdentity | undefined = sessions[threadId];
    if (!session) {
      throw new Error(`子 Agent 会话路径缺少父会话：${threadId}`);
    }
    path.push(session);
    threadId = session.sessionItem.parentThreadId;
  }

  return path.reverse().map((session, index, items) => ({
    type: index === items.length - 1 ? 'current' : 'ancestor',
    threadId: session.sessionItem.threadId,
    label: threadDisplayLabel(session),
  }));
}

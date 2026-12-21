import type { SubagentNode } from '@ririv/agent-ui';
import type { SessionStatePayload } from '../types';
import { readSubagentLabel } from '../navigation/threadBreadcrumbs';
import { subagentStatus } from './subagentStatus';

export type SubagentTrackSession = Omit<SubagentNode, 'children' | 'label'> & {
  parentThreadId: string;
  label: string | null;
};
export type SubagentTrackIndex = Readonly<Record<string, SubagentTrackSession>>;

export function projectSubagentTrack(
  session: SessionStatePayload,
  previous: SubagentTrackSession | undefined,
): SubagentTrackSession | undefined {
  const { threadId, parentThreadId } = session.sessionItem;
  if (parentThreadId === null) return undefined;
  const label = readSubagentLabel(session.sessionItem);
  const status = subagentStatus(session);
  const startedAtMs = session.currentTurnStartedAtMs;
  const reply = session.subagentReplyActivity;
  const replyOrder = reply && reply.turnId === session.currentTurnId ? reply.latestOrder : undefined;
  if (previous && previous.parentThreadId === parentThreadId && previous.threadId === threadId &&
    previous.label === label && previous.status === status &&
    previous.startedAtMs === startedAtMs && previous.replyOrder === replyOrder) return previous;
  return { threadId, parentThreadId, label, status, startedAtMs, replyOrder };
}

/** 根据任务轨道摘要构建完整子树，不依赖会话正文。 */
export function buildSubagentTree(
  rootThreadId: string,
  sessions: SubagentTrackIndex,
): SubagentNode[] {
  const childrenByParent = new Map<string, SubagentTrackSession[]>();
  for (const session of Object.values(sessions)) {
    const { parentThreadId } = session;
    const siblings = childrenByParent.get(parentThreadId) ?? [];
    siblings.push(session);
    childrenByParent.set(parentThreadId, siblings);
  }

  const path = new Set<string>([rootThreadId]);
  const visit = (parentThreadId: string): SubagentNode[] =>
    // 活动更新不改变导航位置；只按会话身份稳定排序。
    (childrenByParent.get(parentThreadId) ?? []).sort((a, b) => a.threadId.localeCompare(b.threadId)).map((session) => {
      const { threadId, label, status, startedAtMs, replyOrder } = session;
      if (path.has(threadId)) {
        throw new Error(`子 Agent 会话树存在循环：${threadId}`);
      }
      if (label === null) throw new Error(`子 Agent ${threadId} 缺少名称和角色`);
      path.add(threadId);
      const children = visit(threadId);
      path.delete(threadId);
      return { threadId, label, status, startedAtMs, replyOrder, children };
    });

  return visit(rootThreadId);
}

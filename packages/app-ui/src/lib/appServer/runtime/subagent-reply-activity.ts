import type { SessionStatePayload } from '$lib/types';

let sequence = 0;

export function receiveSubagentReplyText(turnId: string, itemId: string, text: string) {
  if (!text.trim()) return undefined;
  return { turnId, itemId, order: ++sequence };
}

type ReplyArrival = NonNullable<ReturnType<typeof receiveSubagentReplyText>>;

/** 只记录子代理当前轮次中首次收到可见正文的消息，不让后续片段抢回焦点。 */
export function trackSubagentReply(
  session: SessionStatePayload,
  arrival: ReplyArrival | undefined,
): SessionStatePayload {
  if (!arrival || session.sessionItem.parentThreadId === null ||
      !session.agentTurnRunning || session.currentTurnId !== arrival.turnId) return session;

  const activity = session.subagentReplyActivity?.turnId === arrival.turnId
    ? session.subagentReplyActivity : undefined;
  if (activity?.itemIds.includes(arrival.itemId)) return session;
  const turn = session.turns.findLast(({ id }) => id === arrival.turnId);
  if (turn?.items.some((item) => item.id === arrival.itemId &&
      item.type === 'agentMessage' && item.text.trim().length > 0)) return session;

  return {
    ...session,
    subagentReplyActivity: {
      turnId: arrival.turnId,
      itemIds: [...(activity?.itemIds ?? []), arrival.itemId],
      latestOrder: Math.max(activity?.latestOrder ?? 0, arrival.order),
    },
  };
}

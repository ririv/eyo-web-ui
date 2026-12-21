import type { PendingInteraction } from '@ririv/agent-ui';

export function interactionId(request: PendingInteraction): string {
  return request.type === 'elicitation' ? request.value.requestId : request.value.id;
}

export function enqueueInteraction(
  queue: PendingInteraction[],
  request: PendingInteraction,
): PendingInteraction[] {
  const index = queue.findIndex(
    (entry) => entry.type === request.type && interactionId(entry) === interactionId(request),
  );
  if (index < 0) return [...queue, request];
  // 重复恢复不调整顺序；同一请求的数据更新不影响其它卡片。
  return queue.map((entry, position) => (position === index ? request : entry));
}

export function removeInteraction(
  queue: PendingInteraction[],
  type: PendingInteraction['type'],
  id: string,
): PendingInteraction[] {
  return queue.filter((entry) => entry.type !== type || interactionId(entry) !== id);
}

import type { AppServerThreadItem, AppServerTurn } from '@ririv/codex-api';
import type { ReasoningTiming } from '@ririv/agent-ui';
import type { SessionStatePayload } from '$lib/types';

// 历史记录只认同一条思考的起止时间，不借用整轮耗时，也不把缺少结束时间当成仍在运行。
export function recordedReasoningTiming(
  { startedAtMs, completedAtMs }: Extract<AppServerThreadItem, { type: 'reasoning' }>,
): ReasoningTiming | undefined {
  if (startedAtMs == null || completedAtMs == null || completedAtMs < startedAtMs) return undefined;
  return { type: 'finished', durationMs: completedAtMs - startedAtMs };
}

export function recordReasoningTiming(
  previous: ReasoningTiming | undefined,
  phase: 'started' | 'completed',
  nowMs: number,
): ReasoningTiming | undefined {
  if (phase === 'started') return previous ?? { type: 'running', startedAtMs: nowMs };
  if (previous?.type !== 'running') return previous;
  return { type: 'finished', durationMs: Math.max(0, nowMs - previous.startedAtMs) };
}

export function settleReasoningTimings(
  overlays: SessionStatePayload['itemOverlays'],
  turns: AppServerTurn[],
  previousTurns: AppServerTurn[],
): SessionStatePayload['itemOverlays'] {
  let next = overlays;
  for (const [index, turn] of turns.entries()) {
    if (turn.status === 'inProgress' || turn === previousTurns[index]) continue;
    for (const item of previousTurns[index]?.id === turn.id
      ? [...previousTurns[index].items, ...turn.items]
      : turn.items) {
      const overlay = next[item.id];
      if (item.type !== 'reasoning' || overlay?.reasoningTiming?.type !== 'running') continue;
      if (next === overlays) next = { ...overlays };
      // 中断可能没有 item/completed，轮次结束时也要停止计时。
      next[item.id] = {
        ...overlay,
        streamLifecycle: { type: 'completed' },
        reasoningTiming: recordReasoningTiming(overlay.reasoningTiming, 'completed', Date.now()),
      };
    }
  }
  return next;
}

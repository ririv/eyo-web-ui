const TURN_BATCH_SIZE = 16;

export type ConversationHistoryWindow =
  | { type: 'latest' }
  | { type: 'fromTurn'; turnId: string }
  | { type: 'all' };

type TurnIdentity = { id: string };

export function historyWindowStart(turns: readonly TurnIdentity[], window: ConversationHistoryWindow) {
  if (window.type === 'all') return 0;
  if (window.type === 'fromTurn') {
    const index = turns.findIndex((turn) => turn.id === window.turnId);
    if (index !== -1) return index;
    // 回退或替换历史可能删掉窗口首轮；此时从修改后的最近一批重新打开。
  }
  return Math.max(0, turns.length - TURN_BATCH_SIZE);
}

export function pinHistoryWindow(turns: readonly TurnIdentity[], start: number): ConversationHistoryWindow {
  return start === 0 ? { type: 'all' } : { type: 'fromTurn', turnId: turns[start].id };
}

export function revealEarlierHistory(turns: readonly TurnIdentity[], start: number): ConversationHistoryWindow {
  return pinHistoryWindow(turns, Math.max(0, start - TURN_BATCH_SIZE));
}

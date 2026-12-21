import type {
  AppServerThread,
  AppServerThreadTurnsListResponse,
  AppServerTurn,
} from '@ririv/codex-api';
import type { SessionStatePayload } from '$lib/types';
import { mergeTurnsById, sessionAfterThreadResume, sessionWithTurns } from './session-turns';

type ReconcileClient = {
  rpc: <T>(method: string, params: Record<string, unknown>) => Promise<T>;
  session: (threadId: string) => SessionStatePayload | undefined;
  replace: (threadId: string, session: SessionStatePayload) => void;
};

// 已有正文时先看最后一轮。只有离开期间产生了新轮次，才继续分页补齐。
const TAIL_PAGE_SIZE = 16;

function sameProtocolValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
      a.every((value, index) => sameProtocolValue(value, b[index]));
  }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(a);
  return keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) &&
      sameProtocolValue((a as Record<string, unknown>)[key], right[key]));
}

/** 订阅恢复后拉取最新轮次；查询期间的实时事件比快照优先。 */
export async function reconcileThreadTurns(threadId: string, client: ReconcileClient) {
  const before = client.session(threadId);
  if (!before) return;
  const { thread } = await client.rpc<{ thread: AppServerThread }>('thread/read', {
    threadId,
    includeTurns: false,
  });
  const anchor = before.turns.at(-1);
  let cursor: string | null = null;
  const newestFirst: AppServerTurn[] = [];
  let page: AppServerThreadTurnsListResponse;
  do {
    page = await client.rpc<AppServerThreadTurnsListResponse>('thread/turns/list', {
      threadId,
      cursor,
      limit: anchor && cursor === null ? 1 : TAIL_PAGE_SIZE,
      sortDirection: 'desc',
      itemsView: 'full',
    });
    const anchorIndex = anchor ? page.data.findIndex((turn) => turn.id === anchor.id) : -1;
    const relevant = anchorIndex === -1 ? page.data : page.data.slice(0, anchorIndex + 1);
    for (const turn of relevant) {
      if (turn.id !== anchor?.id || !sameProtocolValue(turn, anchor)) newestFirst.push(turn);
    }
    cursor = page.nextCursor;
    // 补齐断线期间跨页的新轮次，已有历史无需重新读取。
    if (anchorIndex !== -1) break;
  } while (anchor && cursor !== null);

  const current = client.session(threadId);
  if (!current) return;
  // 不以旧快照覆盖查询期间的正文增量、Turn 开始/结束或加载结果。
  if (
    current.turns !== before.turns ||
    current.agentTurnRunning !== before.agentTurnRunning ||
    current.currentTurnId !== before.currentTurnId
  )
    return;
  const turns = newestFirst.length === 0
    ? current.turns
    : mergeTurnsById(current.turns, newestFirst.reverse());
  let next = turns === current.turns ? current : sessionWithTurns(current, turns);
  if (thread.status.type === 'active') {
    // 元数据可早于首个 Turn 持久化；不能因为历史暂时为空就显示空闲。
    next = { ...next, agentTurnRunning: true };
  } else {
    next = sessionAfterThreadResume(next, thread.status);
  }
  if (before.turns.length === 0) {
    next = { ...next, historyCursor: cursor, hasMoreHistory: cursor !== null };
  }
  if (next.turns === current.turns && next.agentTurnRunning === current.agentTurnRunning &&
    next.currentTurnId === current.currentTurnId &&
    next.currentTurnStartedAtMs === current.currentTurnStartedAtMs &&
    next.historyCursor === current.historyCursor && next.hasMoreHistory === current.hasMoreHistory &&
    !current.isLoading) return;
  client.replace(threadId, { ...next, isLoading: false });
}

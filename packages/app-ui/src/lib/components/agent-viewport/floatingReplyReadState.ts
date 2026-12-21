import type { SessionStatePayload } from '$lib/types';

type TurnHeader = Pick<SessionStatePayload['turns'][number], 'id' | 'status'>;
export type FloatingReplyReadSnapshot = { turns: readonly TurnHeader[]; isLoading?: boolean };
export const FLOATING_REPLY_READ_CONTEXT = Symbol('floatingReplyReadState');

/** 字幕未读以实际观察到的最新轮次为准，不用侧栏的后台任务状态猜测是否有新回复。 */
export class FloatingReplyReadState {
  private readonly latest = new Map<string, TurnHeader>();
  private readonly unread = new Map<string, string>();

  observe(sessions: Readonly<Record<string, FloatingReplyReadSnapshot>>, mainReadThreadId: string | null) {
    for (const id of this.latest.keys()) {
      if (Object.hasOwn(sessions, id)) continue;
      this.latest.delete(id);
      this.unread.delete(id);
    }
    for (const [id, session] of Object.entries(sessions))
      this.observeThread(id, session, id === mainReadThreadId ? 'reading' : 'unobserved');
  }

  observeThread(id: string, session: FloatingReplyReadSnapshot, focus: 'reading' | 'unobserved') {
    const turn = session.turns.at(-1);
    // 首次加载历史只建立基准，不能把一个早已结束的回复误当成新结果。
    if (session.isLoading || !turn) return;
    const previous = this.latest.get(id);
    if (!previous || previous.id !== turn.id || previous.status !== turn.status) {
      this.latest.set(id, { id: turn.id, status: turn.status });
      this.unread.delete(id);
      if (previous && turn.status === 'completed' && focus === 'unobserved')
        this.unread.set(id, turn.id);
    }
    if (focus === 'reading') this.markRead(id, turn.id);
  }

  markRead(threadId: string, turnId: string) {
    if (this.unread.get(threadId) === turnId) this.unread.delete(threadId);
  }

  /** 在选中目标会话时一次性取走未读结果；再次切回不能重复补播。 */
  takeUnread(threadId: string, turnId: string): boolean {
    if (this.unread.get(threadId) !== turnId) return false;
    this.markRead(threadId, turnId);
    return true;
  }
}

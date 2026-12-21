import type { FloatingConversation } from '$lib/bridge/phoneFloating.svelte';
import type { SessionStatePayload } from '$lib/types';
import type { FloatingReplyReadState } from './floatingReplyReadState';
import { createFloatingReplyStream, type FloatingReply, type FloatingReplyPlayback } from './floatingReplyStream';

type CaptionSession = Pick<SessionStatePayload, 'turns' | 'itemOverlays' | 'isLoading'>;
type CaptionBatch = { playback: 'live' | 'replay'; messages: FloatingReply[] };

export function createFloatingReplyPlayback(read: FloatingReplyReadState) {
  let selected: FloatingConversation | { type: 'initial' } = { type: 'initial' };
  const project = createFloatingReplyStream();

  return (threadId: string | null, session: CaptionSession | null): CaptionBatch | null => {
    if (threadId === null) {
      selected = { type: 'unselected' };
      return null;
    }
    if (!session || session.isLoading) return null;
    const previous = selected;
    const sameThread = previous.type === 'thread' && previous.threadId === threadId;
    selected = { type: 'thread', threadId };
    const turn = session.turns.at(-1);
    if (!turn) return null;

    // 切入时先同步目标自己的轮次，避免依赖根组件与浮窗 effect 的调度先后。
    read.observeThread(threadId, session, sameThread ? 'reading' : 'unobserved');
    const messages = turn.items.filter((item) => item.type === 'agentMessage');
    const final = messages.findLast((item) => item.phase === 'final_answer');

    // 初次打开只建立基准。同一会话实时播放过程说明和最终回复。
    // 换会话才补播，且只补未读的最新已完成轮次中最后一条明确的最终回复。
    let playback: FloatingReplyPlayback = { type: 'baseline' };
    if (sameThread) playback = { type: 'live' };
    else if (
      previous.type !== 'initial' &&
      turn.status === 'completed' &&
      final &&
      read.takeUnread(threadId, turn.id)
    )
      playback = { type: 'catchUp', finalId: final.id };

    if (turn.status === 'completed') read.markRead(threadId, turn.id);
    const updates = project(
      turn.id,
      messages.map((item) => ({
        id: item.id,
        text: item.text,
        complete:
          turn.status !== 'inProgress' ||
          session.itemOverlays[item.id]?.streamLifecycle?.type !== 'streaming',
      })),
      playback,
    );
    return updates.length === 0 ? null : {
      playback: playback.type === 'catchUp' ? 'replay' : 'live',
      messages: updates,
    };
  };
}

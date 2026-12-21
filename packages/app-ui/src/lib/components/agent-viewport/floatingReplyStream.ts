import { MarkdownStreamPresenter } from '@ririv/agent-ui/markdown/stream';
import { captionRuns, type FloatingReplyRun } from './floatingReplyCaption';

export type FloatingReplyMessage = { id: string; text: string; complete: boolean };
export type FloatingReply =
  | { id: string; phase: 'streaming' | 'complete'; runs: FloatingReplyRun[] }
  | { id: string; phase: 'removed' };
export type FloatingReplyPlayback =
  | { type: 'live' }
  | { type: 'baseline' }
  | { type: 'catchUp'; finalId: string };

function streamMessage() {
  let captions: ReturnType<typeof captionRuns> = [];
  const parser = new MarkdownStreamPresenter(({ blocks }) => {
    captions = captionRuns(blocks);
  });
  return {
    parser,
    emitted: 0,
    preview: null as { index: number; signature: string } | null,
    get captions() {
      return captions;
    },
  };
}

type ReplyState =
  | { type: 'streaming'; stream: ReturnType<typeof streamMessage> }
  | { type: 'complete' };

/**
 * 同一会话实时播放所有 Agent 文字；打开或切入会话先跳过历史。
 * 切入确有未读的已完成轮次时，只允许指定的最后一条最终回复越过历史边界。
 */
export function createFloatingReplyStream() {
  let turnKey: string | null = null;
  const projected = new Map<string, ReplyState>();

  const captionId = (turn: string, message: string, index: number) => JSON.stringify([turn, message, index]);
  function removePreview(turn: string, id: string, state: ReplyState): FloatingReply[] {
    if (state.type !== 'streaming' || !state.stream.preview) return [];
    return [{ id: captionId(turn, id, state.stream.preview.index), phase: 'removed' }];
  }

  return (
    turn: string,
    messages: FloatingReplyMessage[],
    playback: FloatingReplyPlayback,
  ): FloatingReply[] => {
    const updates: FloatingReply[] = [];
    if (turnKey !== turn || playback.type !== 'live') {
      if (turnKey !== null && playback.type === 'live') {
        for (const [id, state] of projected) updates.push(...removePreview(turnKey, id, state));
      }
      turnKey = turn;
      projected.clear();
    }
    const visibleIds = new Set(messages.map((message) => message.id));
    for (const [id, state] of projected) {
      if (visibleIds.has(id)) continue;
      updates.push(...removePreview(turn, id, state));
      projected.delete(id);
    }
    for (const message of messages) {
      const state = projected.get(message.id);
      if (state?.type === 'complete') continue;
      const skipHistory =
        playback.type !== 'live' &&
        (playback.type !== 'catchUp' || playback.finalId !== message.id);
      if (skipHistory && message.complete) {
        projected.set(message.id, { type: 'complete' });
        continue;
      }
      const stream = state?.stream ?? streamMessage();
      if (skipHistory) {
        // 切入正在生成的轮次时，连已经开始的半句也不从头念；从下一个新字幕接上。
        stream.parser.update({ itemKey: message.id, content: message.text, streaming: false });
        stream.emitted = stream.captions.length;
      }
      stream.parser.update({
        itemKey: message.id,
        content: message.text,
        streaming: !message.complete,
      });
      const { captions, preview: previousPreview } = stream;
      const tail = captions.at(-1);
      const completeCount = captions.length - (tail?.phase === 'streaming' ? 1 : 0);
      const start = stream.emitted;
      stream.emitted = Math.max(start, completeCount);
      stream.preview = null;
      // 封段沿用草稿 ID；原先的可见草稿如果不再由 Markdown 产生，则显式移除。
      if (previousPreview && previousPreview.index >= completeCount &&
          (tail?.phase !== 'streaming' || previousPreview.index !== completeCount)) {
        updates.push({ id: captionId(turn, message.id, previousPreview.index), phase: 'removed' });
      }
      for (let index = start; index < completeCount; index++) {
        updates.push({ id: captionId(turn, message.id, index), phase: 'complete', runs: captions[index].runs });
      }
      if (!message.complete && tail?.phase === 'streaming' && completeCount >= start) {
        const signature = JSON.stringify(tail.runs);
        stream.preview = { index: completeCount, signature };
        if (previousPreview?.index !== completeCount || previousPreview.signature !== signature) {
          updates.push({ id: captionId(turn, message.id, completeCount), phase: 'streaming', runs: tail.runs });
        }
      }
      projected.set(
        message.id,
        message.complete ? { type: 'complete' } : { type: 'streaming', stream },
      );
    }
    return updates;
  };
}

import { expect, it } from 'vitest';
import type { AppServerThreadItem, AppServerTurn } from '@ririv/codex-api';
import { createFloatingReplyPlayback } from './floatingReplyPlayback';
import { FloatingReplyReadState } from './floatingReplyReadState';

function turn(id: string, status: AppServerTurn['status'], items: AppServerThreadItem[]) {
  return {
    turns: [
      {
        id,
        status,
        items,
        itemsView: 'full' as const,
        clientTurnId: null,
        rootTurnId: null,
        error: null,
        startedAt: null,
        completedAt: null,
        durationMs: null,
      },
    ],
    isLoading: false,
    itemOverlays: {},
  };
}

function line(
  id: string,
  phase: 'commentary' | 'partial_answer' | 'final_answer',
  text: string,
): AppServerThreadItem {
  return {
    type: 'agentMessage',
    id,
    phase,
    text,
    moderation: null,
    delivery: null,
    memoryCitation: null,
    questions: null,
  };
}

const texts = (batch: ReturnType<ReturnType<typeof createFloatingReplyPlayback>>) =>
  batch?.messages.flatMap((message) => 'runs' in message ? [message.runs.map(({ text }) => text).join('')] : []) ?? [];

it('同一未封段的短句随增量输出，用实时批次且不换标识', () => {
  const captions = createFloatingReplyPlayback(new FloatingReplyReadState());
  expect(captions('A', turn('one', 'inProgress', []))).toBeNull();
  function frame(text: string) {
    return captions('A', {
      ...turn('one', 'inProgress', [line('reply', 'final_answer', text)]),
      itemOverlays: { reply: { streamLifecycle: { type: 'streaming' } } },
    });
  }
  const first = frame('开始');
  const second = frame('开始核对');
  expect(first?.playback).toBe('live');
  expect(second?.playback).toBe('live');
  expect(second?.messages[0]).toMatchObject({ id: first?.messages[0].id, phase: 'streaming' });
  expect(texts(first)).toEqual(['开始']);
  expect(texts(second)).toEqual(['开始核对']);
});

it('原地保持播放，切回只有真正未读的最新轮次，且只补最后一条最终回复', () => {
  const read = new FloatingReplyReadState();
  const captions = createFloatingReplyPlayback(read);
  const a = turn('a1', 'completed', [line('x', 'final_answer', 'A 的历史。')]);
  const b = turn('b1', 'completed', [line('y', 'final_answer', 'B 的历史。')]);
  read.observe({ A: a, B: b }, null);
  expect(captions('A', a)).toBeNull();
  const live = turn('a2', 'inProgress', [line('p2', 'commentary', '实时进度。')]);
  const liveBatch = captions('A', live);
  expect(liveBatch?.playback).toBe('live');
  expect(texts(liveBatch)).toEqual(['实时进度。']);
  expect(captions('B', b)).toBeNull();
  const finished = turn('a2', 'completed', [
    ...live.turns[0].items,
    line('partial', 'partial_answer', '不会补播过程中的回答。'),
    line('final1', 'final_answer', '同轮较早的结果。'),
    line('final2', 'final_answer', '同轮最新最终回复。'),
  ]);
  const replay = captions('A', finished);
  expect(replay?.playback).toBe('replay');
  expect(texts(replay)).toEqual(['同轮最新最终回复。']);
  expect(captions('B', b)).toBeNull();
  expect(captions('A', finished)).toBeNull();
});

it('完成时已经在浮窗看到的内容、没有最终回复的轮次都不补', () => {
  const read = new FloatingReplyReadState();
  const captions = createFloatingReplyPlayback(read);
  const current = turn('a', 'inProgress', []);
  const other = turn('b', 'inProgress', []);
  captions('A', current);
  read.observe({ A: current, B: other }, null);
  const aDone = turn('a', 'completed', [line('a-final', 'final_answer', '实时结果。')]);
  expect(texts(captions('A', aDone))).toEqual(['实时结果。']);
  const bDone = turn('b', 'completed', [line('b-status', 'commentary', '没有最终回复。')]);
  read.observe({ A: aDone, B: bDone }, null);
  expect(captions('B', bDone)).toBeNull();
  expect(captions('A', aDone)).toBeNull();
});

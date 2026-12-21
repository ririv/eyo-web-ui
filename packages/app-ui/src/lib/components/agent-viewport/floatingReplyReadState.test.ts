import { expect, it } from 'vitest';
import type { SessionStatePayload } from '$lib/types';
import { FloatingReplyReadState } from './floatingReplyReadState';

function snapshot(id: string, status: SessionStatePayload['turns'][number]['status']) {
  return { turns: [{ id, status }] };
}

it('A → B → A：已看完的轮次不播，离开期间答完的新轮次只补一次', () => {
  const state = new FloatingReplyReadState();
  state.observe({ A: snapshot('a1', 'completed'), B: snapshot('b1', 'completed') }, 'A');
  expect(state.takeUnread('A', 'a1')).toBe(false);
  expect(state.takeUnread('B', 'b1')).toBe(false);
  state.observe({ A: snapshot('a2', 'inProgress'), B: snapshot('b1', 'completed') }, 'B');
  state.observe({ A: snapshot('a2', 'completed'), B: snapshot('b1', 'completed') }, 'B');
  expect(state.takeUnread('A', 'a2')).toBe(true);
  expect(state.takeUnread('A', 'a2')).toBe(false);
});

it('未读只留最新一轮，在主聊天已经读过则不补播', () => {
  const state = new FloatingReplyReadState();
  state.observe({ A: snapshot('a1', 'inProgress') }, null);
  state.observe({ A: snapshot('a1', 'completed') }, null);
  state.observe({ A: snapshot('a2', 'completed') }, null);
  expect(state.takeUnread('A', 'a1')).toBe(false);
  state.observe({ A: snapshot('a2', 'completed') }, 'A');
  expect(state.takeUnread('A', 'a2')).toBe(false);
});

it('聊天历史首次从加载占位出现时，不算新完成', () => {
  const state = new FloatingReplyReadState();
  state.observe({ A: { ...snapshot('a1', 'inProgress'), isLoading: true } }, null);
  state.observe({ A: snapshot('a1', 'completed') }, null);
  expect(state.takeUnread('A', 'a1')).toBe(false);
});

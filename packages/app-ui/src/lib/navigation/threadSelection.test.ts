import { expect, it, vi } from 'vitest';
import { createThreadSelection } from './threadSelection.svelte';

it('删除当前会话时清空选择，但不取消另一个待打开的会话', () => {
  const navigation = createThreadSelection();
  const publish = vi.fn();
  navigation.subscribe(publish);
  navigation.begin('a').select('a');
  const opening = navigation.begin('b');
  navigation.forget('a');
  opening.select('b');
  expect(publish.mock.calls).toEqual([['a', 'web'], [null, 'web'], ['b', 'web']]);
});

it('返回新草稿或删除待打开会话后，迟到结果不再改变选择', () => {
  const navigation = createThreadSelection();
  navigation.begin('a').select('a');
  const removed = navigation.begin('b');
  navigation.forget('b');
  removed.select('b');
  expect(navigation.activeThreadId).toBe('a');

  const creating = navigation.begin();
  navigation.openDraft();
  creating.select('created');
  expect(navigation.activeThreadId).toBeNull();
});

import { expect, it, vi } from 'vitest';
import type { DisplayedConversation } from '$lib/bridge/phoneFloating.svelte';
import { createAndroidConversationSelection } from './androidConversationSelection';

function snapshot(revision: number, id: string | null): DisplayedConversation {
  return { revision, conversation: id === null ? { type: 'unselected' } : { type: 'thread', threadId: id } };
}

it('浮窗选中 B 后，Web 同步打开 B，不写回宿主，重建也恢复 B', () => {
  const apply = vi.fn();
  const select = vi.fn();
  const options = { select, apply, onError: vi.fn() };
  const web = createAndroidConversationSelection(options);
  expect(web.initialize(snapshot(1, 'a'))).toBe('a');
  web.receive(snapshot(2, 'b'));
  web.receive(snapshot(1, 'a'));
  expect(apply.mock.calls).toEqual([['b', false]]);
  expect(select).not.toHaveBeenCalled();
  web.dispose();
  const reopened = createAndroidConversationSelection(options);
  expect(reopened.initialize(snapshot(2, 'b'))).toBe('b');
});

it('浮窗新建会话把空白选择交给主界面，不恢复上一条会话', () => {
  const apply = vi.fn();
  const select = vi.fn();
  const web = createAndroidConversationSelection({ select, apply, onError: vi.fn() });
  web.initialize(snapshot(1, 'a'));
  web.receive(snapshot(2, null), true);
  web.receive(snapshot(1, 'a'));
  expect(apply.mock.calls).toEqual([[null, true]]);
  expect(select).not.toHaveBeenCalled();
});

it('Web 写入期间收到更新时，最终按宿主的最新版本呈现', async () => {
  const apply = vi.fn();
  const { promise, resolve } = Promise.withResolvers<DisplayedConversation>();
  const select = vi.fn(() => promise);
  const web = createAndroidConversationSelection({ select, apply, onError: vi.fn() });
  web.receive(snapshot(1, 'a'));
  expect(web.initialize(snapshot(0, null))).toBe('a');
  const choosingInWeb = web.publish(snapshot(0, 'b').conversation);
  web.receive(snapshot(3, 'c'));
  expect(apply).not.toHaveBeenCalled();
  resolve(snapshot(2, 'b'));
  await choosingInWeb;
  expect(select).toHaveBeenCalledWith({ type: 'thread', threadId: 'b' });
  expect(apply.mock.calls).toEqual([['c', false]]);
  web.receive(snapshot(4, null));
  expect(apply).toHaveBeenLastCalledWith(null, false);
});

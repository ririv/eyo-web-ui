// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import * as m from '$lib/paraglide/messages.js';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { pendingSessionAction, sessionActionItems } from './sessionActions';
import { createThreadSelection } from './threadSelection.svelte';
import appLink from '../../../app-link.json';

afterEach(() => {
  dialogStore.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('复制菜单所属会话的链接，不复制当前页面地址', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('isSecureContext', true);
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const toast = vi.spyOn(sharedMessageStore, 'success').mockReturnValue(0);
  try {
    const bridge = {
      navigation: createThreadSelection(),
      threadFork: vi.fn(),
      threadSetName: vi.fn(),
      threadSetPinned: vi.fn(),
      threadArchive: vi.fn(),
      deleteSession: vi.fn(),
    };
    sessionActionItems(bridge, { threadId: 'shelf/item', title: '另一条会话' })
      .find((item) => item.id === 'copy-link')!.onSelect();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      `${appLink.scheme}://threads/shelf%2Fitem`,
    );
    await vi.waitFor(() => expect(toast).toHaveBeenCalledExactlyOnceWith(m.session_link_copied()));
    expect(bridge.threadFork).not.toHaveBeenCalled();
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('删除确认绑定原会话，服务拒绝删除时显示失败提示', async () => {
  const bridge = {
    navigation: createThreadSelection(),
    threadFork: vi.fn(),
    threadSetName: vi.fn(),
    threadSetPinned: vi.fn(),
    threadArchive: vi.fn(),
    deleteSession: vi.fn().mockRejectedValue(new Error('删除请求被拒绝')),
  };
  const toast = vi.spyOn(sharedMessageStore, 'error').mockReturnValue(0);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const target = { threadId: 'original', title: '原会话' };
  sessionActionItems(bridge, target).find((item) => item.id === 'delete')!.onSelect();
  target.threadId = 'other';
  target.title = '其他会话';

  expect(dialogStore.options?.message).toBe(m.sidebar_delete_session_confirm({ title: '原会话' }));
  expect(bridge.deleteSession).not.toHaveBeenCalled();
  expect(pendingSessionAction(bridge, 'original')).toBeUndefined();
  dialogStore.options!.onConfirm();
  expect(bridge.deleteSession).toHaveBeenCalledExactlyOnceWith('original');
  expect(pendingSessionAction(bridge, 'original')).toBe('delete');
  await vi.waitFor(() => expect(toast).toHaveBeenCalledExactlyOnceWith(m.session_delete_failed()));
  expect(pendingSessionAction(bridge, 'original')).toBeUndefined();
});

it('创建分支等待期间只锁定来源会话，成功后清除转圈并进入新分支', async () => {
  const fork = Promise.withResolvers<{ thread: { id: string } }>();
  const bridge = {
    navigation: createThreadSelection(),
    threadFork: vi.fn(() => fork.promise),
    threadSetName: vi.fn(), threadSetPinned: vi.fn(), threadArchive: vi.fn(), deleteSession: vi.fn(),
  } as unknown as Parameters<typeof sessionActionItems>[0];
  const session = { threadId: 'original', title: '原会话' };
  const forkItem = () => sessionActionItems(bridge, session).find((item) => item.id === 'fork')!;
  const action = forkItem();
  action.onSelect();
  expect(pendingSessionAction(bridge, 'original')).toBe('fork');
  expect(pendingSessionAction(bridge, 'other')).toBeUndefined();
  expect(forkItem().disabled).toBe(true);
  action.onSelect();
  expect(bridge.threadFork).toHaveBeenCalledExactlyOnceWith({ threadId: 'original', excludeTurns: true });

  fork.resolve({ thread: { id: 'forked' } });
  await vi.waitFor(() => expect(bridge.navigation.activeThreadId).toBe('forked'));
  expect(pendingSessionAction(bridge, 'original')).toBeUndefined();
  expect(forkItem().disabled).toBe(false);
});

it('置顶菜单按会话当前状态切换置顶，失败时显示提示', async () => {
  const bridge = {
    navigation: createThreadSelection(),
    threadFork: vi.fn(),
    threadSetName: vi.fn(),
    threadSetPinned: vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('移动分区失败')),
    threadArchive: vi.fn(),
    deleteSession: vi.fn(),
  };
  const toast = vi.spyOn(sharedMessageStore, 'error').mockReturnValue(0);
  vi.spyOn(console, 'error').mockImplementation(() => {});

  const pin = sessionActionItems(bridge, { threadId: 'a', title: 'A' }).find((item) => item.id === 'pin')!;
  expect(pin.label).toBe(m.sidebar_pin_session());
  pin.onSelect();
  expect(bridge.threadSetPinned).toHaveBeenLastCalledWith('a', true);

  const unpin = sessionActionItems(bridge, { threadId: 'b', title: 'B', pinned: true })
    .find((item) => item.id === 'pin')!;
  expect(unpin.label).toBe(m.sidebar_unpin_session());
  unpin.onSelect();
  expect(bridge.threadSetPinned).toHaveBeenLastCalledWith('b', false);
  await vi.waitFor(() => expect(toast).toHaveBeenCalledExactlyOnceWith(m.session_action_failed()));
});

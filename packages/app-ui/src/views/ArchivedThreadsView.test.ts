// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { requestMockArchiveFailure, takeMockArchiveFailure } from '$lib/components/debug/mock-scenarios/archiveFailurePreview';
import ArchivedThreadsView from './ArchivedThreadsView.svelte';

vi.mock('$lib/bridge/mockMode', () => ({ isMock: true }));

it.each(['success', 'failure'])('分页 %s 不复活已经恢复的会话', async (outcome) => {
  const pending = Promise.withResolvers<unknown>();
  const thread = { id: 'one', name: '归档测试', preview: '', cwd: '/tmp', updatedAt: 1 };
  const bridge = {
    threadList: vi
      .fn()
      .mockResolvedValueOnce({ data: [thread], nextCursor: 'next' })
      .mockReturnValueOnce(pending.promise),
    threadUnarchive: vi.fn().mockResolvedValue({}),
  };
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(ArchivedThreadsView, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
  });
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flushSync();
  };
  try {
    flushSync();
    await settle();
    const buttons = host.querySelectorAll('button');
    buttons[buttons.length - 1].click();
    flushSync();
    buttons[0].click();
    await settle();
    expect(host.textContent).not.toContain('归档测试');
    if (outcome === 'success') pending.resolve({ data: [], nextCursor: null });
    else pending.reject(new Error('网络错误'));
    await settle();
    expect(host.textContent).not.toContain('归档测试');
    if (outcome === 'failure') {
      expect(host.textContent).toContain(m.archived_sessions_load_more_failed());
      expect([...host.querySelectorAll('button')].some(
        (element) => element.textContent?.trim() === m.chat_retry_in_place(),
      )).toBe(true);
    }
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('翻页失败保留已加载的条目，重试只请求失败的游标且不发通知', async () => {
  const row = (id: string, name: string) => ({ id, name, updatedAt: 1, cwd: '/mock' });
  const threadList = vi.fn()
    .mockResolvedValueOnce({ data: [row('first', '周末笔记')], nextCursor: 'more' })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ data: [row('second', '采购清单')], nextCursor: null });
  const toast = vi.spyOn(sharedMessageStore, 'error');
  const target = document.body.appendChild(document.createElement('div'));
  const component = mount(ArchivedThreadsView, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { threadList }]]),
  });
  try {
    await tick();
    await vi.waitFor(() => expect(target.textContent).toContain('周末笔记'));
    const button = (label: string) =>
      [...target.querySelectorAll('button')].find((element) => element.textContent?.trim() === label)!;
    button(m.archived_sessions_load_more()).click();
    await vi.waitFor(() => expect(target.textContent).toContain(m.archived_sessions_load_more_failed()));
    expect(target.textContent).toContain('周末笔记');
    expect(target.querySelector('[role="alert"]')?.textContent).toContain(m.archived_sessions_load_more_failed());
    button(m.chat_retry_in_place()).click();
    await vi.waitFor(() => expect(target.textContent).toContain('采购清单'));
    expect(target.textContent).toContain('周末笔记');
    expect(target.textContent).not.toContain(m.archived_sessions_load_more_failed());
    expect(threadList.mock.calls.map(([query]) => query.cursor)).toEqual([null, 'more', 'more']);
    expect(toast).not.toHaveBeenCalled();
  } finally {
    toast.mockRestore();
    await unmount(component);
    target.remove();
  }
});

it.each(['打开归档页', '已在归档页'])('从 Mock %s时，直接显示分页失败', async (entry) => {
  const row = { id: 'first', name: '周末笔记', updatedAt: 1, cwd: '/mock' };
  const threadList = vi.fn(async ({ cursor }: { cursor: string | null }) => {
    if (cursor === 'more') throw new Error('offline');
    return { data: [row], nextCursor: 'more' };
  });
  if (entry === '打开归档页') requestMockArchiveFailure('pagination');
  const target = document.body.appendChild(document.createElement('div'));
  const component = mount(ArchivedThreadsView, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { threadList }]]),
  });
  try {
    if (entry === '已在归档页') {
      await vi.waitFor(() => expect(target.textContent).toContain('周末笔记'));
      requestMockArchiveFailure('pagination');
    }
    await vi.waitFor(() =>
      expect(target.querySelector('[role="alert"]')?.textContent).toContain(m.archived_sessions_load_more_failed()),
    );
    expect(target.textContent).toContain('周末笔记');
    expect(threadList.mock.calls.map(([query]) => query.cursor))
      .toEqual(entry === '打开归档页' ? [null, 'more'] : [null, null, 'more']);
    expect(takeMockArchiveFailure()).toBeNull();
  } finally {
    await unmount(component);
    target.remove();
  }
});

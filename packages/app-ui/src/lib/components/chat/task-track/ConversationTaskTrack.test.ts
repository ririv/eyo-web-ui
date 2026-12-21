// @vitest-environment jsdom
import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import ConversationTaskTrack from './ConversationTaskTrack.svelte';

it('单项停止在确认后只终止所选进程，取消不发请求', async () => {
  const terminate = vi.fn().mockResolvedValue({ terminated: true });
  const refresh = vi.fn().mockResolvedValue(undefined);
  const session = {
    sessionItem: { threadId: 'track-thread' },
    activeBackgroundTasks: [
      { id: 'first-process', command: 'sleep 1', output: null },
      { id: 'second-process', command: 'sleep 2', output: null },
    ],
    turns: [],
  } satisfies ComponentProps<typeof ConversationTaskTrack>['session'];

  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  const host = document.createElement('div');
  document.body.append(host);
  const track = mount(ConversationTaskTrack, {
    target: host,
    props: { session, plan: null },
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      threadBackgroundTerminalsTerminate: terminate,
      refreshBackgroundTerminals: refresh,
      getSessionSnapshot: () => null,
    }]]),
  });
  try {
    flushSync();
    const pill = host.querySelector<HTMLButtonElement>('.task-pill-track button');
    expect(pill).not.toBeNull();
    pill!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    flushSync();
    const panel = host.querySelector<HTMLElement>('.rounded-popover');
    expect(panel?.style.getPropertyValue('--glass-surface-background')).toBe('var(--color-floating-panel-background)');
    expect(panel?.style.getPropertyValue('--glass-surface-backdrop-filter')).toBe('var(--composer-backdrop-filter)');
    expect(pill?.style.getPropertyValue('--glass-surface-backdrop-filter')).toBe('');
    const second = [...host.querySelectorAll('li')]
      .find((row) => row.textContent?.includes('sleep 2'));
    const stop = second?.querySelectorAll('button').item(1);
    expect(stop).toBeTruthy();
    expect(stop?.textContent?.trim()).toBe('');
    expect(stop?.getAttribute('aria-label')).toBeTruthy();
    stop!.click();
    expect(dialogStore.isOpen).toBe(true);
    expect(dialogStore.options?.intent).toBe('danger');
    expect(terminate).not.toHaveBeenCalled();
    dialogStore.close();
    expect(terminate).not.toHaveBeenCalled();
    stop!.click();
    dialogStore.options?.onConfirm();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledWith('track-thread'));
    expect(terminate).toHaveBeenCalledExactlyOnceWith('track-thread', 'second-process');
    expect(host.querySelector('[data-tool-detail-scroll]')).toBeNull();
  } finally {
    dialogStore.close();
    await unmount(track);
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('两个会话都运行后台终端时，打开的终端面板也不会随会话切换', async () => {
  const threadId = fromStore(writable('a'));
  const bridge = { refreshBackgroundTerminals: vi.fn().mockResolvedValue(undefined) };
  const target = document.body.appendChild(document.createElement('div'));
  const component = mount(ConversationTaskTrack, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: {
      get session() {
        return {
          sessionItem: { threadId: threadId.current },
          activeBackgroundTasks: [{ id: threadId.current, command: `命令 ${threadId.current}` }],
          turns: [],
        };
      },
      plan: null,
      placement: 'top',
    },
  });
  const pill = () => target.querySelector<HTMLButtonElement>('.task-pill-track button')!;
  // 胶囊会带上最新命令，只检查面板内容。
  const panelText = () => target.querySelector('.task-track > [role="presentation"]')?.textContent ?? '';
  try {
    flushSync();
    pill().click();
    flushSync();
    expect(pill().getAttribute('aria-expanded')).toBe('true');
    expect(panelText()).toContain('命令 a');

    flushSync(() => { threadId.current = 'b'; });
    expect(pill().getAttribute('aria-expanded')).toBe('false');
    expect(panelText()).not.toContain('命令 a');
    expect(panelText()).not.toContain('命令 b');

    flushSync(() => { threadId.current = 'a'; });
    expect(pill().getAttribute('aria-expanded')).toBe('false');
    pill().click();
    flushSync();
    expect(panelText()).toContain('命令 a');
    expect(panelText()).not.toContain('命令 b');
  } finally {
    await unmount(component);
    target.remove();
  }
});

// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { createEmojiPluginIcon } from '@ririv/app-plugin-runtime';
import type { RightPanelInputMode } from '$lib/plugins/rightPanels';
import ChatHeader from './ChatHeader.svelte';
import * as m from '$lib/paraglide/messages.js';
import { sessionActionItems } from '$lib/navigation/sessionActions';
import { createThreadSelection } from '$lib/navigation/threadSelection.svelte';

const sessionActions = () => sessionActionItems(
  {
    navigation: createThreadSelection(), threadFork: vi.fn(), threadSetName: vi.fn(),
    threadSetPinned: vi.fn(), threadArchive: vi.fn(), deleteSession: vi.fn(),
  },
  { threadId: 'root', title: '主任务' },
);

async function withRightPanel(
  inputMode: RightPanelInputMode,
  verify: (fixture: {
    host: HTMLElement;
    messages: HTMLElement;
    onOpen: ReturnType<typeof vi.fn>;
  }) => void,
  panelIds = ['files'],
  canSwipeOpen = true,
) {
  const host = document.body.appendChild(document.createElement('div'));
  const messages = host.appendChild(document.createElement('div'));
  vi.spyOn(messages, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 750));
  const onOpen = vi.fn();
  const component = mount(ChatHeader, {
    target: host,
    props: {
      breadcrumbs: [],
      onOpenThread: vi.fn(),
      onOpenSidebar: vi.fn(),
      rightPanelGestureTarget: messages,
      rightPanel: {
        panels: panelIds.map((id) => ({ id, title: id, icon: createEmojiPluginIcon('📁') })),
        open: false,
        inputMode,
        canSwipeOpen,
        onOpen,
        onClose: vi.fn(),
      },
    },
  });
  try {
    flushSync();
    verify({ host, messages, onOpen });
  } finally {
    await unmount(component);
    host.remove();
  }
}

function swipeFrom(target: Element, x: number, dx: number, dy = 0, pointerType = 'touch') {
  const dispatch = (type: string, progress: number) =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerType,
        pointerId: 1,
        isPrimary: true,
        clientX: x + dx * progress,
        clientY: 250 + dy * progress,
      }),
    );
  dispatch('pointerdown', 0);
  dispatch('pointermove', 0.25);
  dispatch('pointermove', 0.75);
  dispatch('pointerup', 1);
  flushSync();
}

it('分支进度显示在会话标题左侧，侧栏按钮仍可使用', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const onOpenSidebar = vi.fn();
  const component = mount(ChatHeader, {
    target: host,
    props: {
      breadcrumbs: [{ type: 'current', threadId: 'root', label: '主任务' }],
      sessionActions: sessionActions(),
      sessionProgress: 'fork',
      onOpenSidebar,
      onOpenThread: vi.fn(),
    },
  });
  try {
    flushSync();
    const progress = host.querySelector('[role="status"]');
    const title = host.querySelector(`[aria-label="${m.chat_header_session_actions()}"]`);
    expect(progress?.textContent?.trim()).toBe(m.session_fork_in_progress());
    expect(progress?.nextElementSibling).toBe(title);
    host.querySelector('button')!.click();
    expect(onOpenSidebar).toHaveBeenCalledOnce();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('触屏从右侧内缘向左拉打开面板，顶栏按钮只在键盘聚焦时可见', async () => {
  await withRightPanel('touch', ({ host, messages, onOpen }) => {
    const button = host.querySelector(`[aria-label="${m.right_panel_open()}"]`);
    expect(button?.parentElement?.classList.contains('sr-only')).toBe(true);
    expect(button?.parentElement?.classList.contains('focus-within:not-sr-only')).toBe(true);
    swipeFrom(messages, 368, -120);
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('files');
  });
});

it('滚动、反向滑动、正文中部、系统边缘和交互控件不打开面板', async () => {
  await withRightPanel('touch', ({ messages, onOpen }) => {
    swipeFrom(messages, 368, -12, 130);
    swipeFrom(messages, 344, 45);
    swipeFrom(messages, 220, -120);
    swipeFrom(messages, 398, -120);
    swipeFrom(messages.appendChild(document.createElement('button')), 368, -120);
    expect(onOpen).not.toHaveBeenCalled();
  });
});

it('已有浮层时不接受聊天区的右侧手势', async () => {
  await withRightPanel(
    'touch',
    ({ messages, onOpen }) => {
      swipeFrom(messages, 368, -120);
      expect(onOpen).not.toHaveBeenCalled();
    },
    ['files'],
    false,
  );
});

it('右内缘的横向滚动区和双指缩放不打开插件面板', async () => {
  await withRightPanel('touch', ({ messages, onOpen }) => {
    const strip = messages.appendChild(document.createElement('div'));
    strip.style.overflowX = 'auto';
    vi.spyOn(strip, 'scrollWidth', 'get').mockReturnValue(500);
    vi.spyOn(strip, 'clientWidth', 'get').mockReturnValue(220);
    swipeFrom(strip, 368, -120);

    const pointer = (type: string, clientX: number, id: number) =>
      messages.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch',
        pointerId: id, isPrimary: id === 1, clientX, clientY: 250 }));
    pointer('pointerdown', 368, 1);
    pointer('pointermove', 345, 1);
    pointer('pointerdown', 250, 2);
    pointer('pointerup', 205, 2);
    pointer('pointerup', 230, 1);
    expect(onOpen).not.toHaveBeenCalled();
    swipeFrom(messages, 368, -90);
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('files');
  });
});

it('触屏有多个面板时复用面板选择菜单', async () => {
  await withRightPanel(
    'touch',
    ({ messages, onOpen }) => {
      swipeFrom(messages, 368, -120);
      expect(onOpen).not.toHaveBeenCalled();
      const menu = document.body.querySelector('[role="menu"]');
      expect(menu?.textContent).toContain('files');
      expect(menu?.textContent).toContain('notes');
    },
    ['files', 'notes'],
  );
});

it('鼠标模式保留顶栏点击，不接管横向拖动', async () => {
  await withRightPanel('pointer', ({ host, messages, onOpen }) => {
    swipeFrom(messages, 368, -120, 0, 'mouse');
    swipeFrom(messages, 368, -120);
    expect(onOpen).not.toHaveBeenCalled();
    const button = host.querySelector<HTMLButtonElement>(`[aria-label="${m.right_panel_open()}"]`)!;
    expect(button.parentElement?.classList.contains('sr-only')).toBe(false);
    button.click();
    expect(onOpen).toHaveBeenCalledExactlyOnceWith('files');
  });
});

it('混合模式同时提供点击和触屏侧滑，不把鼠标拖动当作侧滑', async () => {
  await withRightPanel('hybrid', ({ host, messages, onOpen }) => {
    swipeFrom(messages, 368, -120, 0, 'mouse');
    expect(onOpen).not.toHaveBeenCalled();
    const button = host.querySelector<HTMLButtonElement>(`[aria-label="${m.right_panel_open()}"]`)!;
    expect(button.parentElement?.classList.contains('sr-only')).toBe(false);
    button.click();
    swipeFrom(messages, 368, -120);
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenLastCalledWith('files');
  });
});

it('深层子代理顶栏只显示当前名称，返回按钮一步到主会话', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const open = vi.fn();
  const component = mount(ChatHeader, {
    target: host,
    props: {
      breadcrumbs: [
        { type: 'ancestor', threadId: 'root', label: '主任务' },
        { type: 'ancestor', threadId: 'child', label: '中间层' },
        { type: 'current', threadId: 'nested', label: '当前代理' },
      ],
      onOpenThread: open,
      onOpenSidebar: vi.fn(),
      sessionActions: sessionActions(),
    },
  });
  try {
    flushSync();
    // 子代理切换统一由任务轨道承担，顶栏只显示纯标题。
    expect(host.querySelector('[aria-haspopup="dialog"]')).toBeNull();
    expect(host.textContent).toContain('当前代理');
    expect(host.textContent).not.toContain('中间层');
    (
      host.querySelector(`[aria-label="${m.chat_header_return_main()}"]`) as HTMLButtonElement
    ).click();
    expect(open).toHaveBeenCalledWith('root');
    // 子代理视图标题用于切换线程，不提供会话操作；需要时回主会话操作。
    expect(host.querySelector(`[aria-label="${m.chat_header_session_actions()}"]`)).toBeNull();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('主会话标题的宽屏箭头随菜单翻转，所属项目只在菜单中显示', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(ChatHeader, {
    target: host,
    props: {
      breadcrumbs: [{ type: 'current', threadId: 'root', label: '主任务' }],
      onOpenThread: vi.fn(),
      onOpenSidebar: vi.fn(),
      sessionActions: sessionActions(),
      projectName: 'Folders',
    },
  });
  try {
    flushSync();
    expect(host.textContent).toContain('主任务');
    expect(host.textContent).not.toContain('Folders');
    expect(host.querySelector('[aria-haspopup="dialog"]')).toBeNull();
    // 会话操作并入标题，点击标题打开菜单。
    const title = host.querySelector(
      `[aria-label="${m.chat_header_session_actions()}"]`,
    ) as HTMLButtonElement;
    expect(title.textContent).toContain('主任务');
    const arrow = title.querySelector('svg');
    expect(arrow?.classList.contains('hidden')).toBe(true);
    expect(arrow?.classList.contains('md:block')).toBe(true);
    expect(arrow?.classList.contains('rotate-180')).toBe(false);
    expect(title.getAttribute('aria-expanded')).toBe('false');
    title.click();
    flushSync();
    expect(title.getAttribute('aria-expanded')).toBe('true');
    expect(arrow?.classList.contains('rotate-180')).toBe(true);
    const menu = document.body.querySelector('[role="menu"]');
    expect(Array.from(menu!.querySelectorAll('[role="menuitem"]'), (row) => row.textContent?.trim())).toEqual([
      m.chat_header_fork_session(),
      m.session_copy_link(),
      m.sidebar_pin_session(),
      m.sidebar_rename_session(),
      m.sidebar_archive_session(),
      m.sidebar_delete_session(),
    ]);
    const projectName = menu?.firstElementChild;
    expect(projectName?.textContent?.trim()).toBe('Folders');
    expect(projectName?.querySelector('svg')).not.toBeNull();
    expect(projectName?.querySelector('button')).toBeNull();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('会话菜单在分隔线下直接展示上下文摘要，并能打开明细', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const open = vi.fn();
  const label = m.context_usage_left({ percent: 28 });
  const component = mount(ChatHeader, {
    target: host,
    props: {
      breadcrumbs: [{ type: 'current', threadId: 'root', label: '主任务' }],
      onOpenThread: vi.fn(),
      onOpenSidebar: vi.fn(),
      sessionActions: sessionActions(),
      contextUsageMenu: { title: label, percent: 28, open },
    },
  });
  try {
    flushSync();
    const trigger = host.querySelector<HTMLButtonElement>(
      `[aria-label="${m.chat_header_session_actions()}"]`,
    )!;
    trigger.click();
    flushSync();
    const menu = document.body.querySelector('[role="menu"]')!;
    const summary = menu.lastElementChild as HTMLButtonElement;
    expect(summary.textContent?.trim()).toBe(label);
    expect(summary.querySelector('svg circle[stroke-dashoffset]')).not.toBeNull();
    expect(summary.previousElementSibling?.getAttribute('role')).toBe('separator');
    expect(summary.previousElementSibling?.previousElementSibling?.textContent?.trim()).toBe(
      m.sidebar_delete_session(),
    );
    summary.click();
    flushSync();
    expect(open).toHaveBeenCalledOnce();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('侧栏按钮和可点标题只用背景响应悬浮，仍执行各自的点击操作', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const onOpenSidebar = vi.fn();
  const component = mount(ChatHeader, {
    target: host,
    props: {
      breadcrumbs: [{ type: 'current', threadId: 'root', label: '主任务' }],
      onOpenThread: vi.fn(),
      onOpenSidebar,
      sessionActions: sessionActions(),
    },
  });
  try {
    flushSync();
    const sidebar = host.querySelector<HTMLButtonElement>(`[aria-label="${m.chat_header_open_sidebar()}"]`)!;
    const title = host.querySelector<HTMLButtonElement>(`[aria-label="${m.chat_header_session_actions()}"]`)!;
    for (const [index, button] of [sidebar, title].entries()) {
      expect(button.classList.contains('hover:bg-surface-hover')).toBe(true);
      expect(button.dataset.foregroundHover).toBeUndefined();
      expect(button.dataset.foregroundPress).toBeUndefined();
      const touch = { pointerType: 'touch', pointerId: index + 1, isPrimary: true };
      button.dispatchEvent(new PointerEvent('pointerdown', touch));
      expect(button.hasAttribute('data-foreground-pressed')).toBe(false);
      window.dispatchEvent(new PointerEvent('pointerup', touch));
    }

    sidebar.click();
    expect(onOpenSidebar).toHaveBeenCalledOnce();
    title.click();
    flushSync();
    expect(title.getAttribute('aria-expanded')).toBe('true');
  } finally {
    await unmount(component);
    host.remove();
  }
});

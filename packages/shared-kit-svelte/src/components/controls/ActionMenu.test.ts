// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import ActionMenu from './ActionMenu.svelte';
import { ACTION_MENU_VIEWPORT } from '../../lib/actionMenuViewport';

it('入场缩放不改变菜单右缘对齐或正上方的间距', async () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(612, 634, 32, 32));
  const component = mount(ActionMenu, {
    target: document.body,
    props: {
      open: true,
      triggerElement: trigger,
      items: [{ id: 'test', label: '操作', onSelect: vi.fn() }],
      onClose: vi.fn(),
      dismissOnBack: false,
    },
  });

  try {
    flushSync();
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    // 模拟动画首帧：布局尺寸为 160×90，但绘制尺寸缩小到了 97%。
    Object.defineProperties(menu, {
      offsetWidth: { value: 160 },
      offsetHeight: { value: 90 },
    });
    vi.spyOn(menu, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 155.2, 87.3));
    await tick();
    flushSync();

    expect(menu.style.left).toBe('484px');
    expect(menu.style.top).toBe('536px');
  } finally {
    await unmount(component);
    trigger.remove();
  }
});

it('菜单只用背景响应悬浮，保留插槽中使用 currentColor 的彩色图标', async () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  const component = mount(ActionMenu, {
    target: document.body,
    props: {
      open: true,
      triggerElement: trigger,
      items: [{ id: 'test', label: '品牌操作', onSelect: vi.fn() }],
      itemLeading: createRawSnippet(() => ({
        render: () =>
          '<svg style="color: #008040"><path fill="currentColor"></path><path fill="#ff8040"></path></svg>',
      })),
      onClose: vi.fn(),
      dismissOnBack: false,
    },
  });

  try {
    await tick();
    const button = document.querySelector('[role="menu"] button')!;
    const icon = button.querySelector('svg')!;
    expect(icon.closest('[data-foreground-tint]')).toBeNull();
    expect(button.textContent?.trim()).toBe('品牌操作');
    expect(button.classList.contains('hover:bg-surface-hover')).toBe(true);
    expect(button.hasAttribute('data-foreground-hover')).toBe(false);
    expect(button.hasAttribute('data-foreground-press')).toBe(false);
  } finally {
    await unmount(component);
    trigger.remove();
  }
});

it('等宽下拉列表在底部空间不足时贴着触发器向上展开', async () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(32, 690, 200, 40));
  const component = mount(ActionMenu, {
    target: document.body,
    props: {
      open: true, side: 'auto', align: 'start', matchTriggerWidth: true,
      triggerElement: trigger,
      items: [{ id: 'test', label: '选项', onSelect: vi.fn() }],
      onClose: vi.fn(), dismissOnBack: false,
    },
  });
  try {
    flushSync();
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    Object.defineProperties(menu, {
      offsetHeight: { value: 120 },
      clientHeight: { value: 118 },
      scrollHeight: { value: 118 },
    });
    await tick();
    flushSync();
    expect(menu.style.width).toBe('200px');
    expect(menu.style.left).toBe('32px');
    expect(menu.style.top).toBe('562px');
  } finally {
    await unmount(component);
    trigger.remove();
  }
});

it('宿主视口改变但浏览器没有 resize 时，下拉仍跟随触发框', async () => {
  let height = 510;
  let notify = () => {};
  const unsubscribe = vi.fn();
  const trigger = document.createElement('button');
  document.body.append(trigger);
  const rect = vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(32, 390, 200, 40));
  const component = mount(ActionMenu, {
    target: document.body,
    context: new Map([[ACTION_MENU_VIEWPORT, {
      read: () => ({ top: 0, height }),
      subscribe: (onChange: () => void) => {
        notify = onChange;
        onChange();
        return unsubscribe;
      },
    }]]),
    props: {
      open: true, side: 'auto', align: 'start', matchTriggerWidth: true,
      triggerElement: trigger,
      items: [{ id: 'test', label: '选项', onSelect: vi.fn() }],
      onClose: vi.fn(), dismissOnBack: false,
    },
  });
  try {
    flushSync();
    const menu = document.querySelector<HTMLElement>('[role="menu"]')!;
    Object.defineProperties(menu, {
      offsetHeight: { value: 120 },
      clientHeight: { value: 118 },
      scrollHeight: { value: 118 },
    });
    await tick();
    flushSync();
    expect(menu.style.top).toBe('262px');

    height = 800;
    notify();
    rect.mockReturnValue(new DOMRect(32, 580, 200, 40));
    await tick();
    flushSync();
    expect(menu.style.top).toBe('628px');
    expect(menu.style.maxHeight).toBe('162px');
  } finally {
    await unmount(component);
    trigger.remove();
  }
  expect(unsubscribe).toHaveBeenCalledOnce();
});

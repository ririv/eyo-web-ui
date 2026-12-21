// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, tick, unmount } from 'svelte';
import Badge from './AgentEventMetaBadge.svelte';

it('提示通过独立浮层显示，点击图标不切换外层工具详情', async () => {
  const host = document.createElement('button');
  document.body.append(host);
  const toggle = vi.fn();
  // Svelte 在挂载根委托事件；在委托边界外观测冒泡，不能抢在委托处理前断言。
  document.addEventListener('click', toggle);
  const component = mount(Badge, {
    target: host,
    props: {
      label: '长错误说明'.repeat(30),
      children: createRawSnippet(() => ({ render: () => '<span>×</span>' })),
    },
  });
  try {
    flushSync();
    const trigger = host.querySelector<HTMLElement>('[role="button"]')!;
    trigger.focus();
    flushSync();
    await tick();
    const tooltip = document.querySelector('[role="tooltip"]')!;
    expect(tooltip).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(host.contains(tooltip)).toBe(false);
    expect(tooltip.parentElement?.className).toContain('whitespace-normal');
    expect(tooltip.parentElement?.className).toContain('overflow-wrap:anywhere');
    trigger.click();
    expect(toggle).not.toHaveBeenCalled();

    // 滚动页面后应自动关闭提示并移除焦点
    window.dispatchEvent(new Event('scroll'));
    flushSync();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).not.toBe(trigger);

    // 重新打开后点击外部区域也应关闭提示
    trigger.focus();
    flushSync();
    await tick();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    document.body.click();
    flushSync();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  } finally {
    document.removeEventListener('click', toggle);
    await unmount(component);
    host.remove();
  }
});

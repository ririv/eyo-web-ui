// @vitest-environment jsdom
import { createRawSnippet, mount, tick, unmount } from 'svelte';
import { expect, it } from 'vitest';
import Badge from './Badge.svelte';

it('各徽章可独立传入内容和尺寸，不改写其它徽章的预设', async () => {
  const target = document.createElement('div');
  const preset = mount(Badge, {
    target,
    props: {
      variant: 'success',
      children: createRawSnippet(() => ({ render: () => '<span>成功</span>' })),
    },
  });
  const custom = mount(Badge, {
    target,
    props: {
      class: ['rounded-full', 'text-sm', 'px-3'],
      'aria-hidden': true,
      children: createRawSnippet(() => ({ render: () => '<span>默认</span>' })),
    },
  });
  try {
    await tick();
    const [presetBadge, customBadge] = target.children;
    expect(presetBadge.textContent).toBe('成功');
    expect(presetBadge.classList.contains('text-xs')).toBe(true);
    expect(presetBadge.classList.contains('bg-success/10')).toBe(true);
    expect(customBadge.textContent).toBe('默认');
    expect(customBadge.classList.contains('text-sm')).toBe(true);
    expect(customBadge.classList.contains('px-3')).toBe(true);
    expect(customBadge.classList.contains('text-xs')).toBe(false);
    expect(customBadge.getAttribute('aria-hidden')).toBe('true');
  } finally {
    await unmount(preset);
    await unmount(custom);
  }
});

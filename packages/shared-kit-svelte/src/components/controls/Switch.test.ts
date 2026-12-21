// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import Switch from './Switch.svelte';

it('受控开关发出切换意图，但确认取消后不会显示已开启', async () => {
  const target = document.body.appendChild(document.createElement('div'));
  const onChange = vi.fn();
  const view = mount(Switch, { target, props: { controlled: true, checked: false, label: '插件', onChange } });
  try {
    const button = target.querySelector('button')!;
    flushSync(() => button.click());
    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
    expect(button.getAttribute('aria-checked')).toBe('false');
  } finally {
    await unmount(view);
    target.remove();
  }
});

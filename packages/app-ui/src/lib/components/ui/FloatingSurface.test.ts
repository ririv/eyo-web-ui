// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import * as m from '$lib/paraglide/messages.js';
import Fixture from './FloatingSurface.fixture.svelte';

it('浮层把放大交给调用方，应用返回关闭浮层', async () => {
  const target = document.body.appendChild(document.createElement('div'));
  const geometry = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.tagName === 'BUTTON' ? new DOMRect(30, 80, 60, 25) : new DOMRect(12, 48, 366, 740);
  });
  let dismiss: (() => void) | undefined;
  const onExpand = vi.fn();
  const fixture = mount(Fixture, { target, props: { onExpand, registry: {
    register(layer) {
      dismiss = layer.dismiss;
      return () => { dismiss = undefined; };
    },
  } } });
  const click = (label: string) => {
    const node = [...target.querySelectorAll('button')].find((item) => item.textContent?.trim() === label || item.title === label);
    expect(node).toBeDefined();
    flushSync(() => node!.click());
  };

  try {
    click('Open');
    const content = target.querySelector('textarea');
    expect(content).not.toBeNull();
    click(m.floating_surface_expand());
    expect(onExpand).toHaveBeenCalledOnce();
    expect(target.querySelector('textarea')).toBe(content);
    flushSync(() => dismiss?.());
    expect(target.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await unmount(fixture);
    geometry.mockRestore();
    target.remove();
  }
});

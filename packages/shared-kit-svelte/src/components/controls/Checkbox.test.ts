// @vitest-environment jsdom
import { mount, unmount } from 'svelte';
import { expect, it } from 'vitest';
import Checkbox from './Checkbox.svelte';

it.each([undefined, 18])('按默认尺寸或指定像素绘制复选框：%s', async (size) => {
  const host = document.createElement('div');
  const checkbox = mount(Checkbox, { target: host, props: size === undefined ? {} : { size } });
  try {
    const input = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(input.classList.contains('h-5')).toBe(size === undefined);
    expect(input.classList.contains('w-5')).toBe(size === undefined);
    expect(input.style.width).toBe(size === undefined ? '' : `${size}px`);
    expect(input.style.height).toBe(size === undefined ? '' : `${size}px`);
  } finally {
    await unmount(checkbox);
  }
});

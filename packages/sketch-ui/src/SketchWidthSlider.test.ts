// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import SketchWidthSlider from './SketchWidthSlider.svelte';

afterEach(() => vi.restoreAllMocks());

function pointer(target: EventTarget, type: string, pointerType: 'mouse' | 'touch') {
  target.dispatchEvent(
    Object.assign(new Event(type, { bubbles: true }), {
      pointerType,
      pointerId: 7,
      isPrimary: true,
      button: 0,
    }),
  );
  flushSync();
}

it('鼠标进出只改变悬停态，触屏要等到按压才展开', async () => {
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(SketchWidthSlider, {
    target,
    props: { value: 10, disabled: false, label: '笔迹粗细' },
  });
  try {
    flushSync();
    const input = target.querySelector('input')!;
    const expanded = () => input.parentElement?.classList.contains('expanded');
    expect(expanded()).toBe(false);
    pointer(input, 'pointerenter', 'mouse');
    expect(expanded()).toBe(true);
    pointer(input, 'pointerleave', 'mouse');
    expect(expanded()).toBe(false);
    pointer(input, 'pointerenter', 'touch');
    expect(expanded()).toBe(false);
    pointer(input, 'pointerdown', 'touch');
    expect(expanded()).toBe(true);
    pointer(window, 'pointerup', 'touch');
    expect(expanded()).toBe(false);
  } finally {
    await unmount(view);
    target.remove();
  }
});

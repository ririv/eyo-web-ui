// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { prefersReducedMotion } from 'svelte/motion';
import ReasoningEffortIcon from './ReasoningEffortIcon.svelte';

it.each([
  { effort: 'none', options: ['none', 'low', 'high'], x: 6.2, y: 14 },
  { effort: 'none', options: ['none'], x: 6.2, y: 14 },
  { effort: 'low', options: ['none', 'low', 'high'], x: 10, y: 10.2 },
  { effort: 'low', options: ['low', 'high'], x: 10, y: 10.2 },
  { effort: 'high', options: ['none', 'low', 'high'], x: 13.8, y: 14 },
  {
    effort: 'minimal',
    options: ['none', 'minimal', 'low', 'high'],
    x: 8.1,
    y: 14 - Math.sqrt(3) * 1.9,
  },
])('$effort 按零位与实际强度档位绘制指针', async ({ effort, options, x, y }) => {
  const target = document.createElement('div');
  const component = mount(ReasoningEffortIcon, { target, props: { effort, options } });
  flushSync();
  try {
    const needle = target.querySelector('line[stroke-width="1.5"]')!;
    expect(Number(needle.getAttribute('x2'))).toBeCloseTo(x);
    expect(Number(needle.getAttribute('y2'))).toBeCloseTo(y);
    if (effort === 'none') {
      expect(target.querySelector('circle[data-effort-stop="none"]')).toBeNull();
      expect(target.querySelectorAll('path')).toHaveLength(1);
    }
  } finally {
    await unmount(component);
  }
});

it('指针及进度弧覆盖的档位不画圆点，只保留尚未到达的档位', async () => {
  const target = document.createElement('div');
  const component = mount(ReasoningEffortIcon, {
    target,
    props: { effort: 'medium', options: ['low', 'medium', 'high', 'xhigh'] },
  });
  flushSync();
  try {
    const stops = [...target.querySelectorAll('circle[data-effort-stop]')];
    expect(stops.map((dot) => dot.getAttribute('data-effort-stop'))).toEqual(['high', 'xhigh']);
    expect(stops.every((dot) => dot.getAttribute('r') === '0.85')).toBe(true);
    expect(target.querySelectorAll('path')[1]?.getAttribute('stroke-width')).toBe('1.4');
  } finally {
    await unmount(component);
  }
});

it('动画沿半圆转动，快速调档从当前角度续接，卸载时停止', async () => {
  let time = 0;
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => time);
  const target = document.createElement('div');
  const selection = new SvelteMap([['effort', 'none']]);
  const component = mount(ReasoningEffortIcon, {
    target,
    props: {
      get effort() {
        return selection.get('effort')!;
      },
      options: ['none', 'low', 'high', 'max'],
    },
  });
  const advance = (to: number) => {
    time = to;
    const callback = frames.shift();
    expect(callback).toBeDefined();
    callback!(time);
    flushSync();
  };
  const needle = () => target.querySelector('line[stroke-width="1.5"]')!;
  try {
    flushSync();
    selection.set('effort', 'max');
    flushSync();
    expect(Number(needle().getAttribute('x2'))).toBeCloseTo(6.2);
    advance(80);
    const x = Number(needle().getAttribute('x2'));
    const y = Number(needle().getAttribute('y2'));
    expect(y).toBeLessThan(14);
    expect(Math.hypot(x - 10, y - 14)).toBeCloseTo(3.8);
    selection.set('effort', 'low');
    flushSync();
    expect(Number(needle().getAttribute('x2'))).toBeCloseTo(x);
    advance(80);
    advance(300);
    expect(Number(needle().getAttribute('x2'))).toBeCloseTo(8.1);
  } finally {
    await unmount(component);
    clock.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('系统要求减少动态效果时直接切到目标角度', async () => {
  const preference = vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(true);
  const selection = new SvelteMap([['effort', 'none']]);
  const target = document.createElement('div');
  const component = mount(ReasoningEffortIcon, {
    target,
    props: {
      get effort() {
        return selection.get('effort')!;
      },
      options: ['none', 'low', 'max'],
    },
  });
  try {
    flushSync();
    selection.set('effort', 'max');
    flushSync();
    const needle = target.querySelector('line[stroke-width="1.5"]')!;
    expect(Number(needle.getAttribute('x2'))).toBeCloseTo(13.8);
    expect(Number(needle.getAttribute('y2'))).toBeCloseTo(14);
  } finally {
    await unmount(component);
    preference.mockRestore();
  }
});

it.each([null, 'not-in-catalog'])('档位 %s 未确定时不画零位指针', async (effort) => {
  const target = document.createElement('div');
  const component = mount(ReasoningEffortIcon, {
    target,
    props: { effort, options: ['none', 'low', 'high'] },
  });
  flushSync();
  try {
    expect(target.querySelector('line[stroke-width="1.5"]')).toBeNull();
    expect(target.querySelector('circle:not([data-effort-stop])')).toBeNull();
    expect(target.querySelectorAll('circle[data-effort-stop]')).toHaveLength(3);
  } finally {
    await unmount(component);
  }
});

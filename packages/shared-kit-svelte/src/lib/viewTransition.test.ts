import { describe, expect, it } from 'vitest';
import { viewEnter, viewLeave, type ViewTransitionOptions } from './viewTransition';

const node = {} as Element;

function styleAtMiddle(options: ViewTransitionOptions, role: 'enter' | 'leave'): string {
  const transition = role === 'enter' ? viewEnter(node, options) : viewLeave(node, options);
  return transition.css?.(0.5, 0.5) ?? '';
}

function opacityAt(options: ViewTransitionOptions, role: 'enter' | 'leave', t: number): number {
  const transition = role === 'enter' ? viewEnter(node, options) : viewLeave(node, options);
  const css = transition.css?.(t, 1 - t) ?? '';
  return Number(/opacity:\s*([\d.]+)/.exec(css)?.[1]);
}

describe('共享页面转场', () => {
  it('栈式前进时新页从右侧进入，旧页向左退', () => {
    const options: ViewTransitionOptions = {
      direction: 'forward',
      layout: 'stacked',
      durationMs: 240,
    };
    expect(styleAtMiddle(options, 'enter')).toContain('translate3d(50%');
    expect(styleAtMiddle(options, 'leave')).toContain('translate3d(-15%');
  });

  it('并排布局及同级切换只淡入淡出', () => {
    const split: ViewTransitionOptions = {
      direction: 'forward',
      layout: 'split',
      durationMs: 240,
    };
    expect(styleAtMiddle(split, 'enter')).not.toContain('translate3d');
    expect(
      styleAtMiddle({ ...split, layout: 'stacked', direction: 'none' }, 'enter'),
    ).not.toContain('translate3d');
  });

  it('淡入淡出的两个页面不会同时可见', () => {
    const options: ViewTransitionOptions = {
      direction: 'none',
      layout: 'split',
      durationMs: 240,
    };
    for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
      const entering = opacityAt(options, 'enter', progress);
      const leaving = opacityAt(options, 'leave', 1 - progress);
      expect(Math.min(entering, leaving)).toBe(0);
    }
  });

  it('使用调用方给出的时长和定位策略', () => {
    const options: ViewTransitionOptions = {
      direction: 'backward',
      layout: 'stacked',
      durationMs: 0,
      detach: false,
    };
    expect(viewEnter(node, options).duration).toBe(0);
    expect(styleAtMiddle(options, 'leave')).not.toContain('position:');
  });
});

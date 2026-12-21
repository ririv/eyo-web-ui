// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prefersReducedMotion } from 'svelte/motion';
import { sidebarReveal } from './sidebarReveal';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('侧栏辅助行过渡', () => {
  it('以高度过渡展开整行，包含行底部的留白', () => {
    vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(false);
    const node = document.createElement('div');
    node.style.cssText = 'height:32px;padding:0 8px 4px;margin:0;border:0 solid;opacity:1';
    document.body.append(node);

    const transition = sidebarReveal(node);

    expect(transition.duration).toBe(200);
    expect(transition.css?.(0, 1)).toContain('height: 0px');
    expect(transition.css?.(0, 1)).toContain('padding-bottom: 0px');
    expect(transition.css?.(1, 0)).toContain('height: 32px');
    expect(transition.css?.(1, 0)).toContain('padding-bottom: 4px');
  });

  it('文字随展开进度渐显，不在行高很小时就完全显现', () => {
    vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(false);
    const node = document.createElement('div');
    node.style.cssText = 'height:32px;opacity:0.8';
    document.body.append(node);
    const transition = sidebarReveal(node);

    for (const progress of [0, 0.1, 0.5, 1]) {
      node.style.cssText = transition.css(progress, 1 - progress);
      expect(Number(node.style.opacity)).toBeCloseTo(0.8 * progress);
    }
  });

  it('系统要求减少动态效果时立即完成', () => {
    vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(true);
    const node = document.createElement('div');
    document.body.append(node);

    expect(sidebarReveal(node).duration).toBe(0);
  });
});

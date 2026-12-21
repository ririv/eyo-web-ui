// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { sessionFlip, trackSessionOffset } from './sidebarSessionFlip';

function rowAt(offsetTop: number) {
  const node = document.createElement('div');
  let current = offsetTop;
  Object.defineProperty(node, 'offsetTop', { get: () => current });
  return { node, moveTo: (next: number) => (current = next) };
}

const rects = (fromTop: number, toTop: number) => ({
  from: new DOMRect(0, fromTop, 200, 32),
  to: new DOMRect(0, toTop, 200, 32),
});

describe('sessionFlip', () => {
  it('列表外层位移时不做补偿动画，避免上方辅助行展开时行先下坠再回弹', () => {
    const { node } = rowAt(34);
    trackSessionOffset(node);

    expect(sessionFlip(node, rects(314, 276), { duration: 160 }).duration).toBe(0);
  });

  it('行在列表内的位置变化时仍按重排做 FLIP', () => {
    const { node, moveTo } = rowAt(34);
    trackSessionOffset(node);
    moveTo(0);

    expect(sessionFlip(node, rects(276, 242), { duration: 160 }).duration).toBe(160);
    // 动画后以新位置为起点，下一次纯外层位移不再动画。
    expect(sessionFlip(node, rects(242, 280), { duration: 160 }).duration).toBe(0);
  });
});

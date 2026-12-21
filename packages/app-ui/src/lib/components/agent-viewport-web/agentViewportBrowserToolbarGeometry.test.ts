import { describe, expect, it } from 'vitest';
import {
  clampAgentViewportToolbarCenterY,
  resolveAgentViewportExpandedToolbarGesture,
  resolveAgentViewportToolbarCenterY,
  resolveAgentViewportToolbarEdge,
  resolveAgentViewportToolbarTop,
} from './agentViewportBrowserToolbar';

describe('resolveAgentViewportToolbarEdge', () => {
  it('吸附到指针所在的最近边缘', () => {
    expect(resolveAgentViewportToolbarEdge(99, 200)).toBe('left');
    expect(resolveAgentViewportToolbarEdge(100, 200)).toBe('right');
  });
});

describe('resolveAgentViewportExpandedToolbarGesture', () => {
  it('向右滑时向右收起，与当前把柄位置无关', () => {
    expect(
      resolveAgentViewportExpandedToolbarGesture({
        startX: 550,
        startY: 100,
        endX: 575,
        endY: 104,
      }),
    ).toEqual({ type: 'collapse', edge: 'right' });
    expect(
      resolveAgentViewportExpandedToolbarGesture({
        startX: 33,
        startY: 100,
        endX: 58,
        endY: 104,
      }),
    ).toEqual({ type: 'collapse', edge: 'right' });
  });

  it('向左滑时向左收起，与当前把柄位置无关', () => {
    expect(
      resolveAgentViewportExpandedToolbarGesture({
        startX: 550,
        startY: 100,
        endX: 525,
        endY: 104,
      }),
    ).toEqual({ type: 'collapse', edge: 'left' });
    expect(
      resolveAgentViewportExpandedToolbarGesture({
        startX: 33,
        startY: 100,
        endX: 8,
        endY: 104,
      }),
    ).toEqual({ type: 'collapse', edge: 'left' });
  });

  it('垂直拖动不触发收起', () => {
    expect(
      resolveAgentViewportExpandedToolbarGesture({
        startX: 550,
        startY: 100,
        endX: 575,
        endY: 180,
      }),
    ).toEqual({ type: 'move' });
  });
});

describe('clampAgentViewportToolbarCenterY', () => {
  it('限制在视口边距内', () => {
    expect(clampAgentViewportToolbarCenterY(0, 44, 800)).toBe(30);
    expect(clampAgentViewportToolbarCenterY(400, 44, 800)).toBe(400);
    expect(clampAgentViewportToolbarCenterY(800, 44, 800)).toBe(770);
  });
});

describe('resolveAgentViewportToolbarCenterY', () => {
  it('视口旋转后按相对位置重算并保持在可见范围内', () => {
    expect(resolveAgentViewportToolbarCenterY(0.5, 44, 800)).toBe(400);
    expect(resolveAgentViewportToolbarCenterY(0.5, 44, 400)).toBe(200);
    expect(resolveAgentViewportToolbarCenterY(0.95, 44, 400)).toBe(370);
  });
});

describe('resolveAgentViewportToolbarTop', () => {
  it('不同高度的展开态和收起态保持相同中心', () => {
    const expandedTop = resolveAgentViewportToolbarTop(0.5, 42, 800);
    const collapsedTop = resolveAgentViewportToolbarTop(0.5, 44, 800);
    expect(expandedTop + 42 / 2).toBe(400);
    expect(collapsedTop + 44 / 2).toBe(400);
  });
});

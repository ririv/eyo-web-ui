// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  canActivateSidebarDrawerDrag,
  canActivateSidebarReferenceDrag,
  clampSidebarDrawerOffset,
  resolveSidebarDrawerRelease,
} from './sidebarDrawerGesture';

describe('侧栏会话与抽屉的拖动方向', () => {
  it('触屏在同一会话行向右引用，向左收起，向下留给列表滚动', () => {
    const row = document.createElement('button');
    row.setAttribute('data-conversation-drag-source', '');
    const title = row.appendChild(document.createElement('span'));
    const touch = { pointerType: 'touch', startTarget: title, deltaY: 1 } as const;

    expect(canActivateSidebarReferenceDrag({ ...touch, deltaX: 12 })).toBe(true);
    expect(canActivateSidebarDrawerDrag({ ...touch, deltaX: 12 })).toBe(false);
    expect(canActivateSidebarReferenceDrag({ ...touch, deltaX: -12 })).toBe(false);
    expect(canActivateSidebarDrawerDrag({ ...touch, deltaX: -12 })).toBe(true);
    expect(canActivateSidebarReferenceDrag({ ...touch, deltaX: 5, deltaY: 16 })).toBe(false);
    expect(canActivateSidebarReferenceDrag({ ...touch, pointerType: 'mouse', deltaX: 5, deltaY: 16 })).toBe(true);
  });
});

describe('clampSidebarDrawerOffset', () => {
  it('位移限制在完全收起与完全展开之间', () => {
    expect(clampSidebarDrawerOffset(-100, 256)).toBe(-100);
    expect(clampSidebarDrawerOffset(40, 256)).toBe(0);
    expect(clampSidebarDrawerOffset(-400, 256)).toBe(-256);
  });
});

describe('resolveSidebarDrawerRelease', () => {
  it('没有明显甩动时，拖过三分之一宽度才收起', () => {
    expect(resolveSidebarDrawerRelease({ from: 'open', offset: -86, width: 256, velocityX: 0 })).toBe('close');
    expect(resolveSidebarDrawerRelease({ from: 'open', offset: -85, width: 256, velocityX: 0 })).toBe('open');
  });

  it('从关闭态拉出三分之一才打开，短拖松手退回关闭态', () => {
    expect(resolveSidebarDrawerRelease({ from: 'close', offset: -170, width: 256, velocityX: 0 })).toBe('open');
    expect(resolveSidebarDrawerRelease({ from: 'close', offset: -171, width: 256, velocityX: 0 })).toBe('close');
  });

  it('向左快甩时即使只拖了一小段也收起', () => {
    expect(resolveSidebarDrawerRelease({ from: 'open', offset: -30, width: 256, velocityX: -0.4 })).toBe('close');
  });

  it('拖到很远但最后向右快甩回来，抽屉弹回展开', () => {
    expect(resolveSidebarDrawerRelease({ from: 'open', offset: -200, width: 256, velocityX: 0.4 })).toBe('open');
  });

  it('甩动不够快时仍按位置决定', () => {
    expect(resolveSidebarDrawerRelease({ from: 'open', offset: -200, width: 256, velocityX: 0.3 })).toBe('close');
    expect(resolveSidebarDrawerRelease({ from: 'open', offset: -30, width: 256, velocityX: -0.3 })).toBe('open');
  });
});

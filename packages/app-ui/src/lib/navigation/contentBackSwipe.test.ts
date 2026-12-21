// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installContentBackSwipe } from './contentBackSwipe';
import { createHostNavigation } from './hostBack';

const pageBack = vi.fn();
const dismiss = vi.fn();
let canGoUp: boolean;
let overlayOpen: boolean;
let target: HTMLElement;
let dispose: () => void;
const preview = { move: vi.fn(), settle: vi.fn<(commit: (() => void) | null) => void>(), cancel: vi.fn() };
let previewAvailable: boolean;

beforeEach(() => {
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(400);
  target = document.createElement('div');
  document.body.append(target);
  canGoUp = true;
  overlayOpen = false;
  previewAvailable = false;
  dismiss.mockImplementation(() => {
    if (!overlayOpen) return false;
    overlayOpen = false;
    return true;
  });
  dispose = installContentBackSwipe(document, createHostNavigation(
    () => overlayOpen, dismiss, () => canGoUp ? pageBack : null,
  ), () => previewAvailable ? preview : null);
});

afterEach(() => {
  dispose();
  target.remove();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function touch(type: 'start' | 'move' | 'end' | 'cancel', x: number, y = 160, contacts = 1) {
  const point = { identifier: 1, clientX: x, clientY: y } as Touch;
  const event = new TouchEvent(`touch${type}`, {
    bubbles: true, cancelable: true,
    touches: type === 'end' || type === 'cancel' ? [] : contacts === 1 ? [point] : [point, point],
    changedTouches: [point],
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('半屏返回手势', () => {
  it('从左半屏内侧右滑优先关闭浮层，再滑才返回上一级', () => {
    overlayOpen = true;
    for (const expected of [0, 1]) {
      expect(touch('start', 195)).toBe(false);
      expect(touch('move', 212, 164)).toBe(true);
      expect(touch('move', 316, 171)).toBe(true);
      touch('end', 316, 171);
      expect(pageBack).toHaveBeenCalledTimes(expected);
    }
  });

  it.each([
    ['右半屏', 201, 230, 160],
    ['向左滑', 140, 131, 161],
    ['先纵滑再向右', 140, 143, 181],
  ])('%s不触发返回', (_name, from, x, y) => {
    touch('start', from);
    expect(touch('move', x, y)).toBe(false);
    expect(touch('move', 320)).toBe(false);
    touch('end', 320);
    expect(pageBack).not.toHaveBeenCalled();
  });

  it.each(['水平滚动区', '画板', '已露出参数按钮的工具行'])('%s优先处理自己的手势', (region) => {
    if (region === '水平滚动区') {
      target.style.overflowX = 'auto';
      vi.spyOn(target, 'scrollWidth', 'get').mockReturnValue(500);
      vi.spyOn(target, 'clientWidth', 'get').mockReturnValue(240);
    } else if (region === '画板') {
      target.setAttribute('data-sketch-board', '');
    } else {
      target.dataset.argumentsSwipe = 'revealed';
    }
    touch('start', 100);
    expect(touch('move', 240)).toBe(false);
    touch('end', 240);
    expect(pageBack).not.toHaveBeenCalled();
  });

  it.each(['系统取消', '加入第二根手指', '回拖未过门槛'])('%s不提交返回', (reason) => {
    touch('start', 100);
    expect(touch('move', 130)).toBe(true);
    if (reason === '系统取消') touch('cancel', 230);
    if (reason === '加入第二根手指') touch('start', 130, 160, 2);
    touch('end', reason === '回拖未过门槛' ? 109 : 230);
    expect(pageBack).not.toHaveBeenCalled();
  });

  it('聊天根页没有可返回目标时不接管右滑', () => {
    canGoUp = false;
    touch('start', 100);
    expect(touch('move', 225)).toBe(false);
    touch('end', 225);
    expect(dismiss).not.toHaveBeenCalled();
  });

  it('按住期间更新预览，不导航；松手完成退场才导航', () => {
    previewAvailable = true;
    touch('start', 110);
    touch('move', 170);
    touch('move', 250);
    expect(preview.move.mock.calls).toEqual([[60], [140]]);
    expect(pageBack).not.toHaveBeenCalled();
    touch('end', 250);
    expect(pageBack).not.toHaveBeenCalled();
    preview.settle.mock.lastCall?.[0]?.();
    expect(pageBack).toHaveBeenCalledOnce();
  });

  it('越过门槛后明显往左回拖，仍然撤销预览', () => {
    previewAvailable = true;
    touch('start', 110);
    touch('move', 265);
    touch('move', 232);
    expect(preview.move).toHaveBeenLastCalledWith(122);
    touch('end', 232);
    expect(preview.settle).toHaveBeenCalledWith(null);
    expect(pageBack).not.toHaveBeenCalled();
  });
});

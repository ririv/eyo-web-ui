// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { touchUnavailableFeedback } from './touchUnavailableFeedback';

function pointer(
  target: HTMLElement,
  type: string,
  pointerType: string,
  { prevent = false, detail = 1, pointerId = 1 } = {},
) {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    detail,
    isPrimary: true,
    pointerId,
    pointerType,
  });
  if (prevent) event.preventDefault();
  target.dispatchEvent(event);
}

function pressAndRelease(target: HTMLElement, pointerType = 'touch') {
  pointer(target, 'pointerdown', pointerType);
  pointer(target, 'pointerup', pointerType);
}

it.each(['touch', 'mouse'])('触摸轻点只播放一次，不依赖 click 的指针类型（%s）', (clickType) => {
  const row = document.createElement('div');
  const animate = vi.spyOn(row, 'animate');
  const action = touchUnavailableFeedback(row);
  try {
    pressAndRelease(row);
    expect(animate).not.toHaveBeenCalled();
    pointer(row, 'click', clickType);
    pointer(row, 'click', clickType);
    expect(animate).toHaveBeenCalledOnce();
  } finally {
    action.destroy();
  }
});

it('不会把拖拽取消、独立控件、鼠标或键盘操作当成有效的触摸轻点', () => {
  const row = document.createElement('div');
  const button = row.appendChild(document.createElement('span'));
  button.setAttribute('role', 'button');
  const animate = vi.spyOn(row, 'animate');
  const action = touchUnavailableFeedback(row);
  try {
    pointer(row, 'pointerdown', 'touch');
    pointer(row, 'pointercancel', 'touch');
    pointer(row, 'click', 'mouse');
    pointer(row, 'pointerdown', 'touch', { pointerId: 2 });
    pointer(row, 'pointerup', 'touch', { pointerId: 3 });
    pointer(row, 'click', 'mouse');
    pressAndRelease(row);
    pointer(row, 'click', 'mouse', { prevent: true });
    pointer(row, 'click', 'mouse');
    pressAndRelease(button);
    pointer(button, 'click', 'touch');
    pressAndRelease(row);
    pointer(row, 'click', 'mouse', { detail: 0 });
    pressAndRelease(row);
    pressAndRelease(row, 'mouse');
    pointer(row, 'click', 'mouse');
    expect(animate).not.toHaveBeenCalled();
  } finally {
    action.destroy();
  }
});

it('系统要求减少动态效果时不播放抖动', () => {
  const row = document.createElement('div');
  const animate = vi.spyOn(row, 'animate');
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const match = vi.spyOn(window, 'matchMedia').mockReturnValue({ ...media, matches: true });
  const action = touchUnavailableFeedback(row);
  try {
    pressAndRelease(row);
    pointer(row, 'click', 'touch');
    expect(animate).not.toHaveBeenCalled();
  } finally {
    action.destroy();
    match.mockRestore();
  }
});

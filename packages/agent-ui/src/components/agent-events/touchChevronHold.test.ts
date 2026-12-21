// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { touchChevronHold } from './touchChevronHold';

let node: HTMLButtonElement;
let action: ReturnType<typeof touchChevronHold>;

beforeEach(() => {
  vi.useFakeTimers();
  node = document.createElement('button');
  document.body.append(node);
  action = touchChevronHold(node, true);
});

afterEach(() => {
  action.destroy();
  node.remove();
  vi.useRealTimers();
});

function pointer(
  type: string,
  { pointerType = 'touch', pointerId = 1, x = 0, target = node as EventTarget } = {},
) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0 });
  Object.defineProperties(event, {
    pointerType: { value: pointerType },
    pointerId: { value: pointerId },
    isPrimary: { value: true },
  });
  target.dispatchEvent(event);
  return event;
}

const showsChevron = () => node.hasAttribute('data-touch-chevron');

it.each(['touch', 'pen'])('按住 %s 时只切换箭头，松手仍可点击', (pointerType) => {
  const click = vi.fn();
  node.addEventListener('click', click);
  expect(pointer('pointerdown', { pointerType }).defaultPrevented).toBe(false);
  vi.advanceTimersByTime(89);
  expect(showsChevron()).toBe(false);
  vi.advanceTimersByTime(1);
  expect(showsChevron()).toBe(true);
  expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
  pointer('pointerup', { pointerId: 2, target: document.body });
  expect(showsChevron()).toBe(true);
  pointer('pointerup', { pointerType, target: document.body });
  expect(showsChevron()).toBe(false);
  node.click();
  expect(click).toHaveBeenCalledOnce();
});

it('滑动、取消和短按都取消切换，即使箭头已出现也立即清除', () => {
  pointer('pointerdown');
  pointer('pointermove', { x: 9 });
  vi.advanceTimersByTime(90);
  expect(showsChevron()).toBe(false);
  pointer('pointerdown');
  pointer('pointerup');
  vi.advanceTimersByTime(90);
  expect(showsChevron()).toBe(false);
  pointer('pointerdown');
  vi.advanceTimersByTime(90);
  expect(showsChevron()).toBe(true);
  pointer('pointermove', { x: 9 });
  expect(showsChevron()).toBe(false);
  pointer('pointerdown');
  vi.advanceTimersByTime(90);
  pointer('pointercancel');
  expect(showsChevron()).toBe(false);
});

it('鼠标不进入触摸态，没有前置箭头时不启动反馈', () => {
  pointer('pointerdown', { pointerType: 'mouse' });
  vi.advanceTimersByTime(90);
  expect(showsChevron()).toBe(false);
  pointer('pointerdown');
  action.update(false);
  vi.advanceTimersByTime(90);
  expect(showsChevron()).toBe(false);
});

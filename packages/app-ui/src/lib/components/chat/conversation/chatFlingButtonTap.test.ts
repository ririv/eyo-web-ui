// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installChatFlingButtonTap } from './chatFlingButtonTap';

let root: HTMLElement;
let scroller: HTMLElement;
let button: HTMLButtonElement;
let click: ReturnType<typeof vi.fn<() => void>>;
let dispose: () => void;
let time: number;
let hit: Element | null;

beforeEach(() => {
  time = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => time);
  root = document.body.appendChild(document.createElement('section'));
  scroller = root.appendChild(document.createElement('div'));
  button = root.appendChild(document.createElement('button'));
  hit = button;
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true, value: () => hit,
  });
  click = vi.fn<() => void>();
  button.addEventListener('click', click);
  dispose = installChatFlingButtonTap(root, () => scroller);
});

afterEach(() => {
  dispose();
  root.remove();
  Reflect.deleteProperty(document, 'elementFromPoint');
  vi.restoreAllMocks();
});

function touchEvent(target: Element, type: string, y: number, count = 1, cancelable = true) {
  const point = { identifier: 1, clientX: 10, clientY: y };
  const event = new Event(type, { bubbles: true, cancelable });
  Object.defineProperties(event, {
    touches: { value: type === 'touchend' || type === 'touchcancel' ? [] : Array(count).fill(point) },
    changedTouches: { value: [point] },
  });
  target.dispatchEvent(event);
  return event;
}

function fling() {
  touchEvent(scroller, 'touchstart', 300);
  touchEvent(scroller, 'touchmove', 150);
  scroller.scrollTop += 150;
  touchEvent(scroller, 'touchend', 150);
  time += 80;
  scroller.dispatchEvent(new Event('scroll'));
}

it('惯性中的首个轻点直接激活一次，并取消浏览器的合成点击', () => {
  fling();
  time += 70;
  touchEvent(button, 'touchstart', 10);
  expect(touchEvent(button, 'touchend', 11).defaultPrevented).toBe(true);
  expect(click).toHaveBeenCalledOnce();

  button.click();
  expect(click).toHaveBeenCalledTimes(2);
});

it('惯性停止后的普通触摸和鼠标、键盘点击按浏览器的原有路径处理', () => {
  fling();
  time += 200;
  touchEvent(button, 'touchstart', 10);
  expect(touchEvent(button, 'touchend', 10).defaultPrevented).toBe(false);
  expect(click).not.toHaveBeenCalled();
  button.click();
  expect(click).toHaveBeenCalledOnce();
});

it('不可取消的 touchend 也激活一次，只拦截同一触摸可能合成的 click', () => {
  fling();
  touchEvent(button, 'touchstart', 10);
  touchEvent(button, 'touchend', 10, 1, false);
  // 打开菜单后，原按钮可能变为不可交互，仍要压掉同一手势的合成点击。
  button.setAttribute('aria-disabled', 'true');
  const clickEvent = () => new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  const synthesized = clickEvent();
  button.dispatchEvent(synthesized);
  expect(synthesized.defaultPrevented).toBe(true);
  expect(click).toHaveBeenCalledOnce();

  button.removeAttribute('aria-disabled');
  fling();
  touchEvent(button, 'touchstart', 10);
  touchEvent(button, 'touchend', 10, 1, false);
  button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  button.dispatchEvent(clickEvent());
  expect(click).toHaveBeenCalledTimes(3);
});

it.each(['拖动', '长按', '取消', '多指', '移到别处', '被禁用'] as const)('%s 不触发按钮', (gesture) => {
  fling();
  touchEvent(button, 'touchstart', 10);
  if (gesture === '拖动') touchEvent(button, 'touchmove', 30);
  if (gesture === '长按') time += 450;
  if (gesture === '取消') touchEvent(button, 'touchcancel', 10);
  if (gesture === '多指') touchEvent(button, 'touchstart', 10, 2);
  if (gesture === '移到别处') hit = scroller;
  if (gesture === '被禁用') button.disabled = true;
  expect(touchEvent(button, 'touchend', 10).defaultPrevented).toBe(false);
  expect(click).not.toHaveBeenCalled();
});

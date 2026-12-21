// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as m from '../../paraglide/messages.js';
import QueuedUserTurns from './QueuedUserTurns.svelte';

const entries = [{ id: 'one', text: '第一条' }, { id: 'two', text: '第二条' }];
let target: HTMLElement;
let component: ReturnType<typeof mount>;

beforeEach(() => {
  vi.useFakeTimers();
  target = document.createElement('div');
  document.body.append(target);
});

afterEach(async () => {
  await unmount(component);
  target.remove();
  vi.useRealTimers();
});

function pointer(bubble: HTMLButtonElement, type: string, pointerType = 'touch', x = 0) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x });
  Object.assign(event, { pointerType, pointerId: 1 });
  bubble.dispatchEvent(event);
  return event;
}

function render(activeQueuedSubmissionId: string | null = null, queuedEntries = entries) {
  const onManage = vi.fn();
  const onRemove = vi.fn();
  const onSteer = vi.fn();
  component = mount(QueuedUserTurns, {
    target,
    props: { entries: queuedEntries, activeQueuedSubmissionId, onManage, onRemove, onSteer },
  });
  flushSync();

  function bubble(text: string) {
    const button = [...target.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')]
      .find((item) => item.textContent?.trim() === text);
    if (!button) throw new Error(`没有找到待发送气泡：${text}`);
    return button;
  }
  return { bubble, onManage, onRemove, onSteer };
}

const currentMenu = () => document.body.querySelector<HTMLElement>('[role="menu"]');

function hold(bubble: HTMLButtonElement) {
  pointer(bubble, 'pointerdown');
  vi.advanceTimersByTime(450);
  flushSync();
}

it.each([null, 'one'])('有待发送消息时只在最上方显示一条提示线（编辑项：%s）', (activeId) => {
  const { bubble } = render(activeId);
  const notes = target.querySelectorAll('[role="note"]');
  expect(notes).toHaveLength(1);
  expect(notes[0]?.textContent?.trim()).toBe(m.chat_queue_divider());
  expect(notes[0]!.compareDocumentPosition(bubble('第一条')) & Node.DOCUMENT_POSITION_FOLLOWING)
    .toBeTruthy();
});

it('队列为空时不留分隔线', () => {
  render(null, []);
  expect(target.querySelector('[role="note"]')).toBeNull();
});

it('触摸点按仍打开编辑，长按只开菜单并拦掉抬手补发的点击', () => {
  const { bubble, onManage } = render();
  const first = bubble('第一条');
  pointer(first, 'pointerdown');
  pointer(first, 'pointerup');
  first.click();
  expect(onManage).toHaveBeenCalledExactlyOnceWith('one');
  onManage.mockClear();

  hold(first);
  expect(currentMenu()).not.toBeNull();
  expect(pointer(first, 'contextmenu').defaultPrevented).toBe(true);
  pointer(first, 'pointerup');
  first.click();
  expect(onManage).not.toHaveBeenCalled();
});

it.each([
  ['onManage', m.common_edit()],
  ['onRemove', m.chat_queue_remove()],
  ['onSteer', m.chat_queue_steer()],
] as const)('长按非首条待发送消息时，%s 作用于被按住的条目', (handler, label) => {
  const rendered = render('one');
  const second = rendered.bubble('第二条');
  hold(second);
  pointer(second, 'pointerup');
  const item = [...currentMenu()!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
    .find((button) => button.textContent?.trim() === label);
  expect(item).toBeDefined();
  item!.click();
  flushSync();
  expect(rendered[handler]).toHaveBeenCalledExactlyOnceWith('two');
  expect(document.body.querySelector(`button[aria-label="${m.common_close()}"]`)).toBeNull();
});

it('滑动和鼠标右键都不会打开触摸长按菜单', () => {
  const first = render().bubble('第一条');
  pointer(first, 'pointerdown');
  pointer(first, 'pointermove', 'touch', 32);
  vi.advanceTimersByTime(450);
  flushSync();
  expect(currentMenu()).toBeNull();
  pointer(first, 'pointerdown', 'mouse');
  vi.advanceTimersByTime(450);
  expect(pointer(first, 'contextmenu', 'mouse').defaultPrevented).toBe(false);
  flushSync();
  expect(currentMenu()).toBeNull();
});

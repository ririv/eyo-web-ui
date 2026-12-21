// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { modalFocus } from './modalFocus';

const cleanups: Array<() => void> = [];
afterEach(() => {
  cleanups.reverse().forEach((cleanup) => cleanup());
  cleanups.length = 0;
  document.body.replaceChildren();
});

function open() {
  const node = document.createElement('div');
  node.innerHTML = '<button>取消</button><button>确认</button>';
  document.body.append(node);
  const close = vi.fn();
  const action = modalFocus(node, close);
  cleanups.push(action.destroy);
  return { node, close };
}

it('Tab 首尾循环、隔离背景、关闭后恢复焦点', async () => {
  const trigger = document.createElement('button');
  document.body.append(trigger);
  trigger.focus();
  const { node } = open();
  await Promise.resolve();
  const [first, last] = node.querySelectorAll('button');
  expect(trigger.inert).toBe(true);
  expect(document.activeElement).toBe(first);
  last.focus();
  last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  expect(document.activeElement).toBe(first);
  first.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
  );
  expect(document.activeElement).toBe(last);
  cleanups.pop()!();
  expect(Boolean(trigger.inert)).toBe(false);
  expect(document.activeElement).toBe(trigger);
});

it('Escape 只关闭最上层，输入法期间不关闭', async () => {
  const lower = open();
  const upper = open();
  await Promise.resolve();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true }));
  expect(upper.close).not.toHaveBeenCalled();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(upper.close).toHaveBeenCalledOnce();
  expect(lower.close).not.toHaveBeenCalled();
});

it('下层先卸载也不提前解除背景隔离', () => {
  const background = document.createElement('button');
  document.body.append(background);
  open();
  open();
  cleanups.shift()!();
  expect(background.inert).toBe(true);
  cleanups.pop()!();
  expect(Boolean(background.inert)).toBe(false);
});

it('显式初始焦点优先于表单输入框', async () => {
  const node = document.createElement('div');
  node.innerHTML = '<input aria-label="搜索" /><button data-initial-focus>关闭</button>';
  document.body.append(node);
  const action = modalFocus(node, vi.fn());
  cleanups.push(action.destroy);
  await Promise.resolve();
  expect(document.activeElement).toBe(node.querySelector('button'));
});

// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { installComposerImeHeight } from './composerImeHeight';

let scroll: HTMLElement;
let editor: HTMLElement;
let height: number;
let dispose: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  scroll = document.body.appendChild(document.createElement('div'));
  editor = scroll.appendChild(document.createElement('div'));
  editor.style.lineHeight = '24px';
  height = 32;
  Object.defineProperty(scroll, 'clientHeight', { get: () => height });
  dispose = installComposerImeHeight(editor, scroll);
});

afterEach(() => {
  dispose();
  scroll.remove();
  vi.useRealTimers();
});

const limit = () => scroll.style.getPropertyValue('--composer-ime-height-limit');

function beforeInput(inputType: string, data?: string) {
  const event = new InputEvent('beforeinput', { inputType, data, cancelable: true });
  editor.dispatchEvent(event);
  return event;
}

it('双 LF 只预留一行高度，保留随后退格事件', () => {
  expect(beforeInput('insertText', '\n\n').defaultPrevented).toBe(false);
  expect(limit()).toBe('56px');
  expect(beforeInput('deleteContentBackward').defaultPrevented).toBe(false);
  expect(limit()).toBe('56px');
  vi.runAllTimers();
  expect(limit()).toBe('');
});

it('两个紧邻的段落事件只限制第二次增高，普通换行和跨次重复换行不受影响', () => {
  beforeInput('insertParagraph');
  expect(limit()).toBe('');
  height = 56;
  beforeInput('insertParagraph');
  expect(limit()).toBe('56px');
  expect(editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', cancelable: true }))).toBe(true);
  vi.runAllTimers();
  beforeInput('insertParagraph');
  expect(limit()).toBe('');
  beforeInput('insertText', 'a');
  expect(limit()).toBe('');
});

it('接到普通输入或离开编辑框不再限制高度', () => {
  beforeInput('insertText', '\n\n');
  beforeInput('insertText', 'a');
  expect(limit()).toBe('');
  beforeInput('insertText', '\n\n');
  editor.dispatchEvent(new FocusEvent('blur'));
  expect(limit()).toBe('');
});

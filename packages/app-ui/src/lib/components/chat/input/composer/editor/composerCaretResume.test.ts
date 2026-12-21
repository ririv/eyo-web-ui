// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { DockedKeyboardTransition } from '$lib/viewport/iosKeyboardMotion';
import { installComposerCaretResume } from './composerCaretResume';

function setup() {
  let receive: ((transition: DockedKeyboardTransition) => void) | undefined;
  window.codexBridge = {
    platform: 'ios',
    onAgentPort: () => () => {},
    onDockedKeyboardTransition(listener) {
      receive = listener;
      return () => { receive = undefined; };
    },
  };
  vi.useFakeTimers();
  const root = document.body.appendChild(document.createElement('div'));
  root.tabIndex = 0;
  root.contentEditable = 'true';
  root.innerHTML = '<p>ABC</p><p>DEF</p>';
  const first = root.firstChild!.firstChild!;
  const second = root.lastChild!.firstChild!;
  const selection = document.getSelection()!;
  const dispose = installComposerCaretResume(root);
  root.focus();
  selection.collapse(second, 2);
  document.dispatchEvent(new Event('selectionchange'));
  function keyboard(type: DockedKeyboardTransition['type']) {
    receive?.({ type, height: 500, unoccludedHeight: 874, durationMs: 380, bottomSafeArea: 34, keyboardTop: 500,
      curve: { kind: 'bezier', points: [0, 0, 1, 1] } });
  }
  return { root, first, second, selection, dispose, keyboard };
}

afterEach(() => {
  document.body.replaceChildren();
  delete window.codexBridge;
  vi.useRealTimers();
});

it('收起后重新点击输入框，WebKit 把折叠选区重置到文首时恢复原光标', () => {
  const h = setup();
  try {
    h.root.blur();
    h.root.focus();
    h.selection.collapse(h.first, 0);
    document.dispatchEvent(new Event('selectionchange'));
    vi.advanceTimersToNextFrame();
    expect(h.selection.anchorNode).toBe(h.second);
    expect(h.selection.anchorOffset).toBe(2);
  } finally {
    h.dispose();
  }
});

it('原生收起键盘但 DOM 未失焦，重新停靠时也恢复丢失的光标', () => {
  const h = setup();
  try {
    h.keyboard('dismissed');
    h.selection.removeAllRanges();
    h.keyboard('docked');
    vi.advanceTimersToNextFrame();
    expect(h.selection.anchorNode).toBe(h.second);
    expect(h.selection.anchorOffset).toBe(2);
  } finally {
    h.dispose();
  }
});

it('保留本次点击自然落到的其他位置', () => {
  const h = setup();
  try {
    h.root.blur();
    h.root.focus();
    h.selection.collapse(h.first, 1);
    vi.advanceTimersToNextFrame();
    expect(h.selection.anchorNode).toBe(h.first);
    expect(h.selection.anchorOffset).toBe(1);
  } finally {
    h.dispose();
  }
});

it('明确点击首个插入点时允许把光标移到文首', () => {
  const h = setup();
  const hit = {
    startContainer: h.first, startOffset: 0,
    getBoundingClientRect: () => new DOMRect(20, 80, 0, 24),
  };
  Object.defineProperty(document, 'caretRangeFromPoint', { configurable: true, value: () => hit });
  try {
    h.root.blur();
    h.root.dispatchEvent(new MouseEvent('pointerdown', { clientX: 20, clientY: 90 }));
    h.root.focus();
    h.selection.collapse(h.first, 0);
    vi.advanceTimersToNextFrame();
    expect(h.selection.anchorNode).toBe(h.first);
    expect(h.selection.anchorOffset).toBe(0);
  } finally {
    h.dispose();
    Reflect.deleteProperty(document, 'caretRangeFromPoint');
  }
});

it('旧草稿的节点被替换后，不向已脱离编辑器的节点恢复光标', () => {
  const h = setup();
  try {
    h.root.blur();
    h.root.lastChild!.remove();
    h.root.focus();
    h.selection.collapse(h.first, 0);
    vi.advanceTimersToNextFrame();
    expect(h.selection.anchorNode).toBe(h.first);
    expect(h.selection.anchorOffset).toBe(0);
  } finally {
    h.dispose();
  }
});

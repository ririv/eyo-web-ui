// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { installComposerEmptyLineCaret } from './composerEmptyLineCaret';

it('空草稿聚焦时在根节点绘制光标，不等 WebKit 补上选区', () => {
  const root = document.body.appendChild(document.createElement('div'));
  root.tabIndex = 0;
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  const dispose = installComposerEmptyLineCaret(root);
  const marked = () => root.hasAttribute('data-composer-empty-caret');
  try {
    root.focus();
    expect(marked()).toBe(true);
    selection.collapse(root, 0);
    document.dispatchEvent(new Event('selectionchange'));
    expect(marked()).toBe(true);
    root.dispatchEvent(new CompositionEvent('compositionstart'));
    expect(marked()).toBe(false);
    root.append('A');
    root.dispatchEvent(new CompositionEvent('compositionend'));
    expect(marked()).toBe(false);
    root.replaceChildren();
    root.dispatchEvent(new Event('input'));
    expect(marked()).toBe(true);
    root.blur();
    expect(marked()).toBe(false);
  } finally {
    dispose();
    root.remove();
  }
});

it('空行使用真实选区所在段落，普通输入、组合输入和失焦恢复原生光标', () => {
  const root = document.body.appendChild(document.createElement('div'));
  root.tabIndex = 0;
  const first = root.appendChild(document.createElement('p'));
  first.textContent = 'ABC';
  const second = root.appendChild(document.createElement('p'));
  second.append(document.createElement('br'));
  const dispose = installComposerEmptyLineCaret(root);
  const selection = document.getSelection()!;
  const change = () => document.dispatchEvent(new Event('selectionchange'));
  const marked = () => root.querySelector('[data-composer-empty-caret]');
  try {
    root.focus();
    selection.collapse(second, 0);
    change();
    expect(marked()).toBe(second);
    root.dispatchEvent(new CompositionEvent('compositionstart'));
    expect(marked()).toBeNull();
    root.dispatchEvent(new CompositionEvent('compositionend'));
    expect(marked()).toBe(second);
    selection.setBaseAndExtent(first.firstChild!, 0, second, 0);
    change();
    expect(marked()).toBeNull();
    selection.collapse(first.firstChild!, 3);
    change();
    expect(marked()).toBeNull();
    selection.collapse(second, 0);
    change();
    expect(marked()).toBe(second);
    root.blur();
    expect(marked()).toBeNull();
  } finally {
    dispose();
    root.remove();
  }
});

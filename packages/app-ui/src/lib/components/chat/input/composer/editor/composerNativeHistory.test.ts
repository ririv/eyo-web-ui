// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { connectNativeComposerHistory } from './composerNativeHistory';

it('历史栏只同步焦点与可用操作，区分收起键盘和切换输入框', async () => {
  const postMessage = vi.fn();
  window.codexBridge = {
    platform: 'ios',
    onAgentPort: () => () => {},
    composerAccessory: { postMessage },
  };
  const editor = document.createElement('textarea');
  const search = document.createElement('input');
  document.body.append(editor, search);
  const state = {
    kind: 'history' as const, canGoPrevious: true, canGoNext: false, previousLabel: '上', nextLabel: '下',
  };
  const history = connectNativeComposerHistory(editor, () => state, vi.fn());
  try {
    expect(postMessage).toHaveBeenLastCalledWith({ kind: 'hidden' });
    editor.focus();
    expect(postMessage).toHaveBeenLastCalledWith(state);
    history?.refresh();
    expect(postMessage).toHaveBeenCalledTimes(2);
    editor.blur();
    await Promise.resolve();
    expect(postMessage).toHaveBeenLastCalledWith({ kind: 'hidden' });
    editor.focus();
    search.focus();
    await Promise.resolve();
    expect(postMessage).toHaveBeenLastCalledWith({ kind: 'otherEditor' });
  } finally {
    history?.destroy();
    editor.remove();
    search.remove();
    delete window.codexBridge;
  }
});

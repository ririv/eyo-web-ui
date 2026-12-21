import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEditor, $getRoot, $createParagraphNode, $createTextNode } from 'lexical';

function content(text: string) {
  const editor = createEditor();
  editor.update(
    () => {
      $getRoot().append($createParagraphNode().append($createTextNode(text)));
    },
    { discrete: true },
  );
  return editor.getEditorState().toJSON();
}

describe('Web 输入草稿', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it('合法的空 root 不作为待恢复草稿保存', async () => {
    const store = await import('./composerDrafts');
    const key = store.composerDocument('empty', null);
    store.readComposerDraft(key);
    store.writeComposerDraft(key, createEditor().getEditorState().toJSON());
    expect(store.readComposerDraft(key)).toBeUndefined();
  });

  it('新会话、工作区和已有会话分别保存草稿', async () => {
    const store = await import('./composerDrafts');
    const a = store.composerDocument('a', null);
    const b = store.composerDocument('b', null);
    const fresh = store.composerDocument(null, null);
    const workspace = store.composerDocument(null, 'workspace');
    for (const [key, text] of [
      [a, '一'],
      [b, '二'],
      [fresh, '新会话'],
      [workspace, '工作区'],
    ]) {
      store.readComposerDraft(key);
      store.writeComposerDraft(key, content(text));
    }
    expect(store.readComposerDraft(a)?.content).toEqual(content('一'));
    expect(store.readComposerDraft(b)?.content).toEqual(content('二'));
    expect(store.readComposerDraft(fresh)?.content).toEqual(content('新会话'));
    expect(store.readComposerDraft(workspace)?.content).toEqual(content('工作区'));
  });

  it('组件重建和页面恢复保留完整编辑器内容', async () => {
    let store = await import('./composerDrafts');
    const key = store.composerDocument('thread', null);
    store.readComposerDraft(key);
    store.writeComposerDraft(key, content('尚未发送的内容'));
    expect(localStorage.length).toBe(0);
    vi.advanceTimersByTime(300);
    vi.resetModules();
    store = await import('./composerDrafts');
    expect(store.readComposerDraft(key)?.content).toEqual(content('尚未发送的内容'));
  });

  it('发送回执不清除之后重写成相同内容的草稿', async () => {
    const store = await import('./composerDrafts');
    const key = store.composerDocument('thread', null);
    store.readComposerDraft(key);
    const original = content('同样的文字');
    store.writeComposerDraft(key, original);
    const submitted = store.readComposerDraft(key)!;
    store.writeComposerDraft(key, content('不同的文字'));
    store.writeComposerDraft(key, original);
    const cleared = vi.fn();
    store.onComposerDraftCleared(key, cleared);
    store.clearSubmittedComposerDraft(key, submitted);
    expect(store.readComposerDraft(key)?.content).toEqual(original);
    expect(cleared).not.toHaveBeenCalled();
  });
});
// @vitest-environment jsdom

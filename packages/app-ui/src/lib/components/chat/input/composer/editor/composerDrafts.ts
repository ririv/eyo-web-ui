import type { SerializedEditorState } from 'lexical';

// 对象身份代表一次内容修订，只在当前页面内比较，不写入持久化格式。
type ComposerDraft = Readonly<{ content: SerializedEditorState }>;
const drafts = new Map<string, ComposerDraft>();
const clearListeners = new Map<string, Set<() => void>>();
let loaded = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const storageKey = 'infinity.web-composer-drafts';

export function composerDocument(threadId: string | null, workspaceId: string | null) {
  return JSON.stringify(
    threadId === null ? { type: 'new', workspaceId } : { type: 'thread', threadId },
  );
}

export function readComposerDraft(key: string): ComposerDraft | undefined {
  if (!loaded) {
    const value = localStorage.getItem(storageKey);
    if (value) {
      const entries: Record<string, SerializedEditorState> = JSON.parse(value);
      for (const [id, content] of Object.entries(entries)) drafts.set(id, { content });
    }
    window.addEventListener('pagehide', flushComposerDrafts);
    loaded = true;
  }
  return drafts.get(key);
}

export function writeComposerDraft(key: string, content: SerializedEditorState) {
  // 空 root 是合法初始状态，但不能作为 Lexical setEditorState 的参数。
  if (content.root.children.length === 0) {
    if (!drafts.delete(key)) return;
  } else {
    drafts.set(key, { content });
  }
  scheduleFlush();
}

export function clearSubmittedComposerDraft(
  key: string,
  submitted: ComposerDraft,
  beforeClearEditor?: () => void,
) {
  if (drafts.get(key) !== submitted) return;
  drafts.delete(key);
  scheduleFlush();
  beforeClearEditor?.();
  // 回执可能在原输入框卸载之后才到，通知此时打开这份草稿的输入框。
  for (const listener of clearListeners.get(key) ?? []) listener();
}

export function onComposerDraftCleared(key: string, listener: () => void) {
  const listeners = clearListeners.get(key) ?? new Set();
  clearListeners.set(key, listeners);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) clearListeners.delete(key);
  };
}

function scheduleFlush() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(flushComposerDrafts, 300);
}

export function flushComposerDrafts() {
  if (timer) clearTimeout(timer);
  timer = undefined;
  const entries = Array.from(drafts, ([key, { content }]) => [key, content] as const);
  localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(entries)));
}

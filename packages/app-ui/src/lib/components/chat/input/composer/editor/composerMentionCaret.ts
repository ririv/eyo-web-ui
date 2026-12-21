import { isMentionElement } from '$lib/editor/lexicalConfig';

type MentionBoundary = { mention: Element; parent: Element; offset: number };

/** Preserve the valid caret produced by Android's native deletion next to an atomic mention. */
export function installComposerMentionCaret(root: HTMLElement): () => void {
  const document = root.ownerDocument;
  let boundary: MentionBoundary | null = null;

  function clear() {
    boundary = null;
  }

  function remember(event: InputEvent) {
    clear();
    if (event.inputType !== 'deleteContentBackward' || event.isComposing || document.activeElement !== root) return;
    const selection = document.getSelection();
    const parent = selection?.anchorNode;
    if (!selection?.isCollapsed || !(parent instanceof Element) || !root.contains(parent)) return;
    const offset = selection.anchorOffset;
    const mention = parent.childNodes[offset - 1];
    if (isMentionElement(mention)) boundary = { mention, parent, offset };
  }

  function normalize() {
    if (!boundary || document.activeElement !== root) return;
    const selection = document.getSelection();
    const { mention, parent, offset } = boundary;
    if (!selection?.isCollapsed || !selection.anchorNode || !mention.contains(selection.anchorNode) ||
      !root.contains(parent) || parent.childNodes[offset - 1] !== mention) return;

    // Android WebView 在退格后可能用胶囊内部的插入点覆盖刚刚得到的合法光标。
    // 在 Lexical 读取该选区之前恢复原位置，避免它认为选区无效并清空；不改内容，也不重新唤起键盘。
    clear();
    selection.collapse(parent, offset);
  }

  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  root.addEventListener('input', remember, options);
  root.addEventListener('keyup', normalize, options);
  document.addEventListener('selectionchange', normalize, options);
  root.addEventListener('keydown', clear, options);
  root.addEventListener('pointerdown', clear, options);
  root.addEventListener('blur', clear, options);
  return () => listeners.abort();
}

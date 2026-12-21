type Caret = {
  node: Node;
  offset: number;
  content: string | Node | null;
};

type CaretState =
  | { type: 'tracking'; caret: Caret | null }
  | { type: 'suspended'; caret: Caret };

function readCaret(root: HTMLElement): Caret | null {
  const selection = root.ownerDocument.getSelection();
  const node = selection?.anchorNode;
  if (!selection?.isCollapsed || !node || !root.contains(node)) return null;
  const offset = selection.anchorOffset;
  return { node, offset, content: caretContent(node, offset) };
}

function caretContent(node: Node, offset: number) {
  return node.nodeType === Node.TEXT_NODE ? node.nodeValue : node.childNodes[offset] ?? null;
}

function isDocumentStart(root: HTMLElement, caret: Pick<Caret, 'node' | 'offset'>) {
  if (caret.offset !== 0 || !root.contains(caret.node)) return false;
  for (let node: Node | null = caret.node; node && node !== root; node = node.parentNode) {
    if (node.previousSibling) return false;
  }
  return true;
}

/** Preserve the insertion point across iOS keyboard dismissal and refocus. */
export function installComposerCaretResume(root: HTMLElement) {
  const document = root.ownerDocument;
  const window = document.defaultView!;
  let state: CaretState = { type: 'tracking', caret: null };
  let explicitStart = false;
  let frame: number | undefined;

  function track() {
    if (state.type === 'tracking' && document.activeElement === root) {
      state = { type: 'tracking', caret: readCaret(root) };
    }
  }

  function suspend() {
    if (state.type === 'suspended') return;
    const selection = document.getSelection();
    if (selection?.anchorNode && root.contains(selection.anchorNode) && !selection.isCollapsed) {
      state = { type: 'tracking', caret: null };
      return;
    }
    const caret = readCaret(root) ?? state.caret;
    if (caret && !isDocumentStart(root, caret)) state = { type: 'suspended', caret };
  }

  function onPointerDown(event: PointerEvent) {
    if (state.type !== 'suspended') return;
    explicitStart = false;
    const hit = document.caretRangeFromPoint(event.clientX, event.clientY);
    if (!hit || !isDocumentStart(root, { node: hit.startContainer, offset: hit.startOffset })) return;
    const rect = hit.getBoundingClientRect();
    // 只有真的点在首个插入点附近才算显式置于开头，不把点中输入区留白当作同一动作。
    explicitStart = rect.height > 0 && Math.abs(event.clientX - rect.left) <= 8
      && event.clientY >= rect.top && event.clientY <= rect.bottom;
  }

  function resume() {
    if (state.type !== 'suspended' || frame !== undefined || document.activeElement !== root) return;
    // 让这次聚焦的触摸选区先落位，只修正 WebKit 留下的默认起点或空选区。
    frame = window.requestAnimationFrame(() => {
      frame = undefined;
      if (state.type !== 'suspended' || document.activeElement !== root) return;
      const { caret } = state;
      const selection = document.getSelection();
      const current = readCaret(root);
      const hasExplicitRange = selection?.anchorNode && root.contains(selection.anchorNode) && !selection.isCollapsed;
      const shouldRestore = !explicitStart && !hasExplicitRange && (!current || isDocumentStart(root, current))
        && root.contains(caret.node)
        && caret.offset <= (caret.node.nodeType === Node.TEXT_NODE
          ? caret.node.nodeValue!.length : caret.node.childNodes.length)
        && caret.content === caretContent(caret.node, caret.offset);
      explicitStart = false;
      state = { type: 'tracking', caret: current };
      if (shouldRestore) {
        selection?.collapse(caret.node, caret.offset);
        track();
      }
    });
  }

  document.addEventListener('selectionchange', track);
  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('blur', suspend);
  root.addEventListener('focus', resume);
  const unsubscribe = window.codexBridge?.onDockedKeyboardTransition?.(({ type }) => {
    // 宿主也可能只关掉键盘而不让 DOM 失焦，停靠通知覆盖这条路径。
    if (type === 'dismissed' && document.activeElement === root) suspend();
    else if (type === 'docked') resume();
  });
  return () => {
    unsubscribe?.();
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    document.removeEventListener('selectionchange', track);
    root.removeEventListener('pointerdown', onPointerDown);
    root.removeEventListener('blur', suspend);
    root.removeEventListener('focus', resume);
  };
}

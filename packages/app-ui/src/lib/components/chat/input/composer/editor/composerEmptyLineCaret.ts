/**
 * iOS 真机上，DOM 选区已在下一行时，系统光标仍可能画在上一行或工具栏旁边。
 * 只在空段落按真实选区绘制光标，保留系统的输入、选区和编辑菜单。
 */
export function installComposerEmptyLineCaret(root: HTMLElement): () => void {
  const document = root.ownerDocument;
  let marked: HTMLElement | null = null;
  let composing = false;

  function sync() {
    const selection = document.getSelection();
    const anchor = selection?.anchorNode;
    let line: HTMLElement | null = null;
    if (!composing && document.activeElement === root) {
      if (!root.hasChildNodes()) {
        // 新打开的空草稿没有段落，唯一插入点就是根节点起始处。真机上
        // WebKit 会在聚焦后才补上选区；不要等它先绘制一帧游离的光标。
        line = root;
      } else if (selection?.isCollapsed && anchor instanceof HTMLElement
        && anchor.parentElement === root && anchor.tagName === 'P'
        && anchor.childNodes.length === 1 && anchor.firstChild?.nodeName === 'BR') {
        line = anchor;
      }
    }
    // 非空段落、引用内部、选区与候选词仍交给系统。
    if (line === marked) return;
    marked?.removeAttribute('data-composer-empty-caret');
    marked = line;
    marked?.setAttribute('data-composer-empty-caret', '');
  }

  function startComposition() {
    composing = true;
    sync();
  }

  function endComposition() {
    composing = false;
    sync();
  }

  document.addEventListener('selectionchange', sync);
  root.addEventListener('focus', sync);
  root.addEventListener('blur', sync);
  root.addEventListener('input', sync);
  root.addEventListener('compositionstart', startComposition);
  root.addEventListener('compositionend', endComposition);
  return () => {
    document.removeEventListener('selectionchange', sync);
    root.removeEventListener('focus', sync);
    root.removeEventListener('blur', sync);
    root.removeEventListener('input', sync);
    root.removeEventListener('compositionstart', startComposition);
    root.removeEventListener('compositionend', endComposition);
    marked?.removeAttribute('data-composer-empty-caret');
  };
}

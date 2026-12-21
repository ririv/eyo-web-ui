type ClipboardWriteStrategy =
  | { type: 'asyncClipboard'; clipboard: Clipboard }
  | { type: 'selectionCopy' };

function clipboardWriteStrategy(): ClipboardWriteStrategy {
  if (window.isSecureContext && navigator.clipboard) {
    return { type: 'asyncClipboard', clipboard: navigator.clipboard };
  }
  return { type: 'selectionCopy' };
}

function writeWithSelection(text: string, selectionRoot: HTMLElement): void {
  const activeElement =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const selection = document.getSelection();
  const ranges = selection
    ? Array.from({ length: selection.rangeCount }, (_, index) =>
        selection.getRangeAt(index).cloneRange(),
      )
    : [];
  const textarea = document.createElement('textarea');

  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.inset = '0 auto auto 0';
  textarea.style.width = '1px';
  textarea.style.height = '1px';
  textarea.style.opacity = '0';
  textarea.style.fontSize = '16px';
  textarea.style.pointerEvents = 'none';
  selectionRoot.appendChild(textarea);

  textarea.focus({ preventScroll: true });
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
  const copied = document.execCommand('copy');
  textarea.remove();

  selection?.removeAllRanges();
  for (const range of ranges) selection?.addRange(range);
  activeElement?.focus({ preventScroll: true });

  if (!copied) throw new Error('Selection clipboard write was rejected');
}

/**
 * 按当前浏览器能力选择明确的剪贴板写入策略。
 * 移动端非安全来源与部分 WebView 不提供 Async Clipboard API，需在用户手势内同步复制选区。
 */
export async function writeClipboardText(text: string, options?: { selectionRoot: HTMLElement }): Promise<void> {
  const strategy = clipboardWriteStrategy();
  switch (strategy.type) {
    case 'asyncClipboard':
      await strategy.clipboard.writeText(text);
      return;
    case 'selectionCopy':
      // 模态框会隔离外部焦点，临时选区应由调用方放在当前模态框内。
      writeWithSelection(text, options?.selectionRoot ?? document.body);
  }
}

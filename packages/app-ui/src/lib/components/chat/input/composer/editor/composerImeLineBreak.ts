import { $getSelection, $isRangeSelection, type LexicalEditor } from 'lexical';

/** 以软键盘实际提交的换行数更新编辑器。 */
export function installComposerImeLineBreak(editor: LexicalEditor, root: HTMLElement): () => void {
  function onBeforeInput(event: InputEvent) {
    // 安卓搜狗提交 CRLF。iOS 搜狗可能提交两个 LF 后紧接着退格：
    // Lexical 默认把两个 LF 变成一个段落，退格合并后就没有换行。
    // iOS 保留两个段落边界，与它正常的两次 insertParagraph 一致：
    // 退格只合并一个，且光标仍在新段落内，而不是行末一串 BR 的边界。
    const data = event.data;
    if (
      !event.cancelable ||
      event.isComposing ||
      event.inputType !== 'insertText' ||
      (data !== '\r\n' && data !== '\n\n')
    ) return;

    editor.update(
      () => {
        const selection = $getSelection();
        if (!$isRangeSelection(selection)) return;
        const target = event.getTargetRanges?.()[0];
        if (target) selection.applyDOMRange(target);
        event.preventDefault();
        event.stopImmediatePropagation();
        if (data === '\r\n') {
          selection.insertLineBreak(false);
        } else {
          selection.insertParagraph();
          const next = $getSelection();
          if ($isRangeSelection(next)) next.insertParagraph();
        }
      },
      { discrete: true },
    );
  }

  root.addEventListener('beforeinput', onBeforeInput, true);
  return () => root.removeEventListener('beforeinput', onBeforeInput, true);
}

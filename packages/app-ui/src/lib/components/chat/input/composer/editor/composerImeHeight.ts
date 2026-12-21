// 真机采到的两次段落事件和自动退格相隔几毫秒。跨帧时也保持一个很短的布局合并窗口。
const NEWLINE_BURST_MS = 32;

/** 只限制同一次软键盘换行里的中间态，不改变编辑器内容或按键事件。 */
export function installComposerImeHeight(root: HTMLElement, scroll: HTMLElement): () => void {
  const limitProperty = '--composer-ime-height-limit';
  let previousParagraphAt: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function release() {
    clearTimeout(timer);
    timer = undefined;
    scroll.style.removeProperty(limitProperty);
  }

  function limitGrowth(extraHeight: number) {
    if (timer === undefined) {
      scroll.style.setProperty(limitProperty, `${scroll.clientHeight + extraHeight}px`);
    } else {
      clearTimeout(timer);
    }
    timer = setTimeout(release, NEWLINE_BURST_MS);
  }

  function onBeforeInput(event: InputEvent) {
    const previous = previousParagraphAt;
    previousParagraphAt = undefined;
    if (event.isComposing) {
      release();
      return;
    }
    if (event.inputType === 'insertParagraph') {
      previousParagraphAt = event.timeStamp;
      // 第一行自然长高，第二个段落不能再把滚动区撑大。
      if (previous !== undefined && event.timeStamp - previous < NEWLINE_BURST_MS) limitGrowth(0);
    } else if (event.inputType === 'insertText' && event.data === '\n\n' && event.cancelable) {
      // 两个 LF 一起到达时，先只给最终保留的那一行留空间。
      const lineHeight = Number.parseFloat(getComputedStyle(root).lineHeight);
      if (lineHeight > 0) limitGrowth(lineHeight);
    } else if (event.inputType !== 'deleteContentBackward') {
      release();
    }
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Backspace') previousParagraphAt = undefined;
  }

  function onBlur() {
    previousParagraphAt = undefined;
    release();
  }

  root.addEventListener('beforeinput', onBeforeInput, true);
  root.addEventListener('keydown', onKeyDown, true);
  root.addEventListener('blur', onBlur);
  return () => {
    root.removeEventListener('beforeinput', onBeforeInput, true);
    root.removeEventListener('keydown', onKeyDown, true);
    root.removeEventListener('blur', onBlur);
    onBlur();
  };
}

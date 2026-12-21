import type { ComposerRecallDirection } from './composerInputRecall';

type HistoryState =
  | { kind: 'hidden' }
  | { kind: 'otherEditor' }
  | {
      kind: 'history';
      canGoPrevious: boolean;
      canGoNext: boolean;
      previousLabel: string;
      nextLabel: string;
    };

/** Keeps the native keyboard accessory scoped to the focused chat editor. */
export function connectNativeComposerHistory(
  root: HTMLElement,
  readState: () => Extract<HistoryState, { kind: 'history' }>,
  move: (direction: ComposerRecallDirection) => void,
) {
  const win = root.ownerDocument.defaultView;
  const channel = win?.codexBridge?.composerAccessory;
  if (!win || !channel) return;

  let lastState: string | undefined;
  const refresh = () => {
    const active = root.ownerDocument.activeElement;
    const state: HistoryState = active === root ? readState()
      : active?.matches('input, textarea, [contenteditable="true"]')
        ? { kind: 'otherEditor' } : { kind: 'hidden' };
    const serialized = JSON.stringify(state);
    if (lastState === serialized) return;
    lastState = serialized;
    channel.postMessage(state);
  };
  const focusOut = () => {
    // 等这次焦点切换完成，避免 blur 回调还读到离开的编辑器。
    queueMicrotask(() => {
      if (!disposed) refresh();
    });
  };
  const onAction = (event: Event) => {
    const direction: unknown = (event as CustomEvent<unknown>).detail;
    if (
      root.ownerDocument.activeElement !== root ||
      (direction !== 'previous' && direction !== 'next')
    )
      return;
    move(direction);
    refresh();
  };
  let disposed = false;
  root.addEventListener('focus', refresh);
  root.addEventListener('blur', focusOut);
  root.addEventListener('compositionstart', refresh);
  root.addEventListener('compositionend', refresh);
  win.addEventListener('web-ui:composer-history', onAction);
  refresh();
  return {
    refresh,
    destroy() {
      disposed = true;
      root.removeEventListener('focus', refresh);
      root.removeEventListener('blur', focusOut);
      root.removeEventListener('compositionstart', refresh);
      root.removeEventListener('compositionend', refresh);
      win.removeEventListener('web-ui:composer-history', onAction);
      if (lastState !== '{"kind":"hidden"}') channel.postMessage({ kind: 'hidden' });
    },
  };
}

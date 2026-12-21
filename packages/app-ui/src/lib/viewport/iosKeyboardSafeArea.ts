export const COMPOSER_SAFE_BOTTOM = '--app-composer-safe-bottom';
export const IOS_WINDOW_SAFE_BOTTOM = '--app-ios-window-safe-bottom';

type ComposerSafeArea =
  | { type: 'css' }
  | { type: 'docked' }
  | { type: 'dismissing'; inset: number }
  | { type: 'waiting-for-css'; inset: number };

/** Keeps the composer padding and the fixed message mask on the same native safe area. */
export function createIosKeyboardSafeArea(shell: HTMLElement) {
  let state: ComposerSafeArea = { type: 'css' };
  let probe: HTMLElement | undefined;
  let observer: ResizeObserver | undefined;

  function clearProbe() {
    observer?.disconnect();
    observer = undefined;
    probe?.remove();
    probe = undefined;
  }

  function clear() {
    clearProbe();
    state = { type: 'css' };
    shell.style.removeProperty(COMPOSER_SAFE_BOTTOM);
    shell.style.removeProperty(IOS_WINDOW_SAFE_BOTTOM);
  }

  function handOff() {
    if (state.type !== 'waiting-for-css' || !probe) return;
    if (Math.abs(probe.getBoundingClientRect().height - state.inset) <= 0.5) clear();
  }

  return {
    dock(inset: number) {
      clearProbe();
      state = { type: 'docked' };
      shell.style.setProperty(IOS_WINDOW_SAFE_BOTTOM, `${inset}px`);
      shell.style.setProperty(COMPOSER_SAFE_BOTTOM, '0px');
    },
    dismiss(inset: number) {
      clearProbe();
      state = { type: 'dismissing', inset };
      shell.style.setProperty(IOS_WINDOW_SAFE_BOTTOM, `${inset}px`);
      shell.style.setProperty(COMPOSER_SAFE_BOTTOM, `${inset}px`);
    },
    settle() {
      if (state.type !== 'dismissing') return;
      state = { type: 'waiting-for-css', inset: state.inset };
      // 探针在壳外，只量网页自身的安全区。若 WebKit 下一拍才还回安全区，
      // 继续使用动画终点的值，直到两者一致再交还；不逐帧重排。
      const document = shell.ownerDocument;
      probe = document.createElement('span');
      probe.style.cssText = `position:fixed;top:0;left:0;width:0;height:var(${COMPOSER_SAFE_BOTTOM});visibility:hidden;pointer-events:none`;
      document.body.append(probe);
      handOff();
      if (probe) {
        observer = new ResizeObserver(handOff);
        observer.observe(probe);
      }
    },
    dispose: clear,
  };
}

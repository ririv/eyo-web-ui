import { CHAT } from './chatKeyboardTargets';

const DOCKED_KEYBOARD_HOST = 'data-ios-docked-keyboard-host';
const KEYBOARD_LAYOUT = '[data-ios-keyboard-layout]';

type VerticalScroll = {
  scrollTop: number;
  scrollRange: number;
};
/** 只在键盘停靠期间安装非被动触摸监听，正常浏览时不参与手势。 */
export function createIosKeyboardRootPan(document: Document) {
  let detach: (() => void) | undefined;
  const stop = () => {
    detach?.();
    detach = undefined;
  };
  return {
    setDocked(docked: boolean) {
      if (docked) detach ??= installIosKeyboardRootPan(document);
      else stop();
    },
    dispose: stop,
  };
}

/** WebKit 可能把没有可滚余量的触摸转交给最外层视口。 */
export function hasVerticalScrollRoom(scrollers: readonly VerticalScroll[], scrollDelta: number) {
  return scrollers.some(({ scrollTop, scrollRange }) => scrollDelta > 0
    ? scrollRange - scrollTop > 1
    : scrollTop > 1);
}

function installIosKeyboardRootPan(document: Document) {
  let gesture: {
    id: number;
    x: number;
    y: number;
    path: HTMLElement[];
    mode: 'pending' | 'native' | 'blocked';
  } | undefined;
  const clear = () => { gesture = undefined; };

  const start = (event: TouchEvent) => {
    clear();
    const target = event.target;
    if (event.touches.length !== 1 || !(target instanceof Element) ||
        !document.documentElement.hasAttribute(DOCKED_KEYBOARD_HOST) || !target.closest(CHAT)) return;
    const keyboardLayout = target.closest<HTMLElement>(KEYBOARD_LAYOUT);
    if (!keyboardLayout || keyboardLayout.style.getPropertyValue('--app-ios-keyboard-progress') !== '1') return;
    const touch = event.touches[0]!;
    const path = event.composedPath().filter((node): node is HTMLElement =>
      node instanceof HTMLElement && node !== document.body && node !== document.documentElement);
    gesture = { id: touch.identifier, x: touch.clientX, y: touch.clientY, path, mode: 'pending' };
  };

  const move = (event: TouchEvent) => {
    if (!gesture || !event.cancelable || event.touches.length !== 1 || gesture.mode === 'native') return;
    const touch = event.touches[0]!;
    if (touch.identifier !== gesture.id) return;
    if (gesture.mode === 'blocked') {
      event.preventDefault();
      return;
    }
    const dx = touch.clientX - gesture.x;
    const dy = touch.clientY - gesture.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 3) return;
    if (Math.abs(dx) >= Math.abs(dy) || document.getSelection()?.isCollapsed === false) {
      gesture.mode = 'native';
      return;
    }
    const scrollers = gesture.path.flatMap((element) => {
      const range = element.scrollHeight - element.clientHeight;
      if (range <= 1 || !['auto', 'scroll'].includes(getComputedStyle(element).overflowY)) return [];
      return [{ scrollTop: element.scrollTop, scrollRange: range }];
    });
    // 只拦截不能由内层消费的纵向手势。保留消息、编辑器和代码块的原生滚动。
    gesture.mode = hasVerticalScrollRoom(scrollers, -dy) ? 'native' : 'blocked';
    if (gesture.mode === 'blocked') event.preventDefault();
  };

  document.addEventListener('touchstart', start, { capture: true, passive: true });
  document.addEventListener('touchmove', move, { capture: true, passive: false });
  document.addEventListener('touchend', clear, { capture: true, passive: true });
  document.addEventListener('touchcancel', clear, { capture: true, passive: true });
  return () => {
    clear();
    document.removeEventListener('touchstart', start, true);
    document.removeEventListener('touchmove', move, true);
    document.removeEventListener('touchend', clear, true);
    document.removeEventListener('touchcancel', clear, true);
  };
}

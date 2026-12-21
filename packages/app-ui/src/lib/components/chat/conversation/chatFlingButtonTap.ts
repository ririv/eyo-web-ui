const TAP_SLOP_PX = 10;
const TAP_DURATION_MS = 350;
// 只认最近一段仍有滚动事件的手指惯性，静止后的触摸不接管。
const FLING_SAMPLE_MAX_AGE_MS = 120;

type ScrollOrigin = { element: HTMLElement; top: number };
type Contact =
  | { type: 'idle' }
  | {
      type: 'pressed';
      start: Touch;
      scroller: ScrollOrigin | null;
      tap: { button: HTMLButtonElement; startedAt: number } | null;
    }
  | { type: 'dragging'; identifier: number; scroller: ScrollOrigin | null };

function buttonFrom(target: EventTarget | null) {
  return target instanceof Element ? target.closest('button') : null;
}

function enabledButtonFrom(target: EventTarget | null) {
  const button = buttonFrom(target);
  return button && !button.matches(':disabled') && !button.closest('[aria-disabled="true"], [inert]')
    ? button : null;
}

function moved(start: Touch, end: Touch) {
  return Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) > TAP_SLOP_PX;
}

/** 只在聊天列表的触摸惯性期间从触摸结束激活按钮，普通点击仍由浏览器处理。 */
export function installChatFlingButtonTap(root: HTMLElement, getScroller: () => HTMLElement | undefined) {
  let contact: Contact = { type: 'idle' };
  let fling: { scroller: HTMLElement; lastMovementAt: number } | null = null;
  let activated: { button: HTMLButtonElement; at: number } | null = null;

  function clearActivation() {
    activated = null;
  }

  function start(event: TouchEvent) {
    clearActivation();
    const time = performance.now();
    const scroller = getScroller();
    const duringFling = fling !== null && fling.scroller === scroller &&
      time - fling.lastMovementAt < FLING_SAMPLE_MAX_AGE_MS;
    fling = null;
    if (event.touches.length !== 1) {
      contact = { type: 'idle' };
      return;
    }
    const button = duringFling ? enabledButtonFrom(event.target) : null;
    contact = {
      type: 'pressed', start: event.touches[0],
      scroller: scroller && event.target instanceof Node && scroller.contains(event.target)
        ? { element: scroller, top: scroller.scrollTop } : null,
      tap: button && root.contains(button) ? { button, startedAt: time } : null,
    };
  }

  function move(event: TouchEvent) {
    if (contact.type !== 'pressed' || event.touches.length !== 1) return;
    const next = event.touches[0];
    if (next.identifier === contact.start.identifier && moved(contact.start, next))
      contact = { type: 'dragging', identifier: next.identifier, scroller: contact.scroller };
  }

  function end(event: TouchEvent) {
    const previous = contact;
    contact = { type: 'idle' };
    if (previous.type === 'idle' || event.touches.length !== 0 || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    if (previous.type === 'dragging') {
      const origin = previous.scroller;
      if (touch.identifier === previous.identifier && origin && origin.element === getScroller() &&
        origin.element.scrollTop !== origin.top)
        fling = { scroller: origin.element, lastMovementAt: performance.now() };
      return;
    }
    const tap = previous.tap;
    if (!tap || touch.identifier !== previous.start.identifier || moved(previous.start, touch) ||
      performance.now() - tap.startedAt >= TAP_DURATION_MS || event.defaultPrevented) return;
    if (!root.contains(tap.button) ||
      enabledButtonFrom(root.ownerDocument.elementFromPoint(touch.clientX, touch.clientY)) !== tap.button) return;

    // Android WebView 真机在 fling 后仍派发 touchend，但会抑制同一次手势的 click。
    // 有时 touchend 也不可取消，因此同时拦住这次触摸可能跟来的合成 click。
    // 新按下会清除这条记录，键盘点击和本次 button.click() 的 detail 则是 0。
    activated = { button: tap.button, at: performance.now() };
    if (event.cancelable) event.preventDefault();
    tap.button.click();
  }

  function click(event: MouseEvent) {
    if (event.detail === 0 || !activated || performance.now() - activated.at >= TAP_DURATION_MS ||
      buttonFrom(event.target) !== activated.button) return;
    clearActivation();
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function cancel() {
    contact = { type: 'idle' };
    fling = null;
  }

  function scroll(event: Event) {
    if (fling && event.target === fling.scroller) fling.lastMovementAt = performance.now();
  }

  root.addEventListener('touchstart', start, { capture: true, passive: true });
  root.addEventListener('touchmove', move, { capture: true, passive: true });
  root.addEventListener('touchend', end, { capture: true, passive: false });
  root.addEventListener('touchcancel', cancel, true);
  root.addEventListener('pointerdown', clearActivation, true);
  root.addEventListener('click', click, true);
  root.addEventListener('scroll', scroll, { capture: true, passive: true });
  return () => {
    root.removeEventListener('touchstart', start, true);
    root.removeEventListener('touchmove', move, true);
    root.removeEventListener('touchend', end, true);
    root.removeEventListener('touchcancel', cancel, true);
    root.removeEventListener('pointerdown', clearActivation, true);
    root.removeEventListener('click', click, true);
    root.removeEventListener('scroll', scroll, true);
  };
}

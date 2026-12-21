import type { ForegroundFeedbackTone } from './foregroundFeedbackTone';

type Press =
  | { type: 'pointer'; id: number; x: number; y: number }
  | { type: 'key'; key: 'Enter' | ' ' };

const PRESSED_ATTRIBUTE = 'data-foreground-pressed';
const PRESS_ATTRIBUTE = 'data-foreground-press';
const MOVE_THRESHOLD = 8;

/** 只标记瞬时按压态，不阻拦点击、滚动或键盘的原生激活行为。 */
export function foregroundPress(node: HTMLElement, tone: ForegroundFeedbackTone = 'neutral') {
  const view = node.ownerDocument.defaultView;
  let press: Press | null = null;
  node.setAttribute(PRESS_ATTRIBUTE, tone);

  function clear() {
    press = null;
    node.removeAttribute(PRESSED_ATTRIBUTE);
    view?.removeEventListener('pointerup', pointerEnd, true);
    view?.removeEventListener('pointercancel', pointerEnd, true);
    view?.removeEventListener('keyup', keyEnd, true);
    view?.removeEventListener('blur', clear);
  }

  function start(next: Press) {
    if (press || node.matches(':disabled, [aria-disabled="true"]')) return false;
    press = next;
    node.setAttribute(PRESSED_ATTRIBUTE, '');
    view?.addEventListener('blur', clear);
    return true;
  }

  function pointerDown(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    if (start({ type: 'pointer', id: event.pointerId, x: event.clientX, y: event.clientY })) {
      view?.addEventListener('pointerup', pointerEnd, true);
      view?.addEventListener('pointercancel', pointerEnd, true);
    }
  }

  function pointerMove(event: PointerEvent) {
    if (press?.type !== 'pointer' || press.id !== event.pointerId || event.pointerType === 'mouse')
      return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_THRESHOLD) clear();
  }

  function pointerEnd(event: PointerEvent) {
    if (press?.type === 'pointer' && press.id === event.pointerId) clear();
  }

  function keyDown(event: KeyboardEvent) {
    if (event.target !== node || event.repeat || event.altKey || event.ctrlKey || event.metaKey)
      return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (start({ type: 'key', key: event.key })) view?.addEventListener('keyup', keyEnd, true);
  }

  function keyEnd(event: KeyboardEvent) {
    if (press?.type === 'key' && press.key === event.key) clear();
  }

  node.addEventListener('pointerdown', pointerDown);
  node.addEventListener('pointermove', pointerMove);
  node.addEventListener('pointerleave', pointerEnd);
  node.addEventListener('keydown', keyDown);
  node.addEventListener('blur', clear);

  return {
    update(next: ForegroundFeedbackTone = 'neutral') {
      node.setAttribute(PRESS_ATTRIBUTE, next);
    },
    destroy() {
      clear();
      node.removeAttribute(PRESS_ATTRIBUTE);
      node.removeEventListener('pointerdown', pointerDown);
      node.removeEventListener('pointermove', pointerMove);
      node.removeEventListener('pointerleave', pointerEnd);
      node.removeEventListener('keydown', keyDown);
      node.removeEventListener('blur', clear);
    },
  };
}

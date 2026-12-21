const HOLD_MS = 90;
const MOVE_THRESHOLD = 6;
const CHEVRON_ATTRIBUTE = 'data-touch-chevron';

type Pointer = { id: number; x: number; y: number };
type Hold =
  | { type: 'waiting'; pointer: Pointer; timer: ReturnType<typeof setTimeout> }
  | { type: 'held'; pointer: Pointer };

/** 只切换图标形状，不接管点击、滚动、长按菜单或前景变色。 */
export function touchChevronHold(node: HTMLButtonElement, enabled: boolean) {
  const doc = node.ownerDocument;
  let hold: Hold | null = null;

  function clear() {
    if (!hold) return;
    if (hold.type === 'waiting') clearTimeout(hold.timer);
    hold = null;
    node.removeAttribute(CHEVRON_ATTRIBUTE);
    doc.removeEventListener('pointerup', end, true);
    doc.removeEventListener('pointercancel', end, true);
    doc.defaultView?.removeEventListener('blur', clear);
  }

  function start(event: PointerEvent) {
    if (
      !enabled ||
      node.disabled ||
      hold ||
      !event.isPrimary ||
      event.button !== 0 ||
      (event.pointerType !== 'touch' && event.pointerType !== 'pen')
    ) {
      return;
    }
    const pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    const timer = setTimeout(() => {
      hold = { type: 'held', pointer };
      node.setAttribute(CHEVRON_ATTRIBUTE, '');
    }, HOLD_MS);
    hold = { type: 'waiting', pointer, timer };
    doc.addEventListener('pointerup', end, true);
    doc.addEventListener('pointercancel', end, true);
    doc.defaultView?.addEventListener('blur', clear);
  }

  function move(event: PointerEvent) {
    const pointer = hold?.pointer;
    if (pointer?.id !== event.pointerId) return;
    if (
      Math.max(Math.abs(event.clientX - pointer.x), Math.abs(event.clientY - pointer.y)) >
      MOVE_THRESHOLD
    ) {
      clear();
    }
  }

  function end(event: PointerEvent) {
    if (hold?.pointer.id === event.pointerId) clear();
  }

  node.addEventListener('pointerdown', start);
  node.addEventListener('pointermove', move);
  node.addEventListener('pointerleave', end);
  node.addEventListener('lostpointercapture', end);

  return {
    update(next: boolean) {
      enabled = next;
      if (!enabled) clear();
    },
    destroy() {
      clear();
      node.removeEventListener('pointerdown', start);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerleave', end);
      node.removeEventListener('lostpointercapture', end);
    },
  };
}

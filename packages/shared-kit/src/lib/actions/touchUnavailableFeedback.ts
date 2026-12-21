const DISTANCE_PX = 2.5;
const DURATION_MS = 280;

type TapState =
  | { type: 'idle' }
  | { type: 'pressed'; pointerId: number }
  | { type: 'released' };

function isIndependentControl(target: EventTarget | null) {
  return target instanceof Element &&
    target.closest('button, a[href], [role="button"], [role="link"]') !== null;
}

export function touchUnavailableFeedback(node: HTMLElement) {
  let animation: Animation | null = null;
  let tap: TapState = { type: 'idle' };

  function handlePointerDown(event: PointerEvent) {
    tap = event.pointerType === 'touch' && event.isPrimary && !isIndependentControl(event.target)
      ? { type: 'pressed', pointerId: event.pointerId }
      : { type: 'idle' };
  }

  function handlePointerUp(event: PointerEvent) {
    tap = tap.type === 'pressed' && event.pointerId === tap.pointerId && event.pointerType === 'touch'
      ? { type: 'released' }
      : { type: 'idle' };
  }

  function resetTap() {
    tap = { type: 'idle' };
  }

  function handleClick(event: MouseEvent) {
    // 触摸来源由按下、松开确定：iOS WKWebView 真机上的 click 可被标成 mouse（WebKit #282988）。
    // 仍等浏览器确认轻点；横向拖拽残留的 click 由 drag 的捕获监听器取消。
    const released = tap.type === 'released';
    resetTap();
    if (
      !released || event.detail === 0 ||
      event.defaultPrevented ||
      isIndependentControl(event.target) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const reboundDistance = DISTANCE_PX * 0.6;
    animation?.cancel();
    animation = node.animate(
      [
        { translate: '0 0' },
        { translate: `${-DISTANCE_PX}px 0` },
        { translate: `${DISTANCE_PX}px 0` },
        { translate: `${-reboundDistance}px 0` },
        { translate: `${reboundDistance}px 0` },
        { translate: '0 0' },
      ],
      { duration: DURATION_MS, easing: 'ease-out' },
    );
  }

  node.addEventListener('pointerdown', handlePointerDown);
  node.addEventListener('pointerup', handlePointerUp);
  node.addEventListener('pointercancel', resetTap);
  node.addEventListener('contextmenu', resetTap);
  node.addEventListener('click', handleClick);

  return {
    destroy() {
      animation?.cancel();
      node.removeEventListener('pointerdown', handlePointerDown);
      node.removeEventListener('pointerup', handlePointerUp);
      node.removeEventListener('pointercancel', resetTap);
      node.removeEventListener('contextmenu', resetTap);
      node.removeEventListener('click', handleClick);
    },
  };
}

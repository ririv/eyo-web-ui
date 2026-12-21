export type ZoomPoint = { x: number; y: number };
export type ZoomStep = { factor: number; from: ZoomPoint; to: ZoomPoint };

type ZoomOptions = {
  zoom(): number;
  apply(step: ZoomStep): void;
  active(value: boolean): void;
};

type Pinch = { distance: number; center: ZoomPoint };
type Gesture = { type: 'idle' } | { type: 'touch'; pinch: Pinch } | { type: 'trackpad'; scale: number };
type SafariGestureEvent = Event & { scale: number; clientX: number; clientY: number };

export function officeZoom(value: number): number {
  return Math.min(4, Math.max(0.75, value));
}

export function scaledScrollPoint(scroll: ZoomPoint, factor: number, from: ZoomPoint, to: ZoomPoint): ZoomPoint {
  return { x: (scroll.x + from.x) * factor - to.x, y: (scroll.y + from.y) * factor - to.y };
}

export function viewportZoom(node: HTMLElement, options: ZoomOptions) {
  let gesture: Gesture = { type: 'idle' };
  let queued: ZoomStep | undefined;
  let frame: number | undefined;
  let wheelEnd: ReturnType<typeof setTimeout> | undefined;
  const scope = new AbortController();
  const passive = { passive: true, signal: scope.signal };
  const cancelable = { passive: false, signal: scope.signal };

  function local(clientX: number, clientY: number): ZoomPoint {
    const box = node.getBoundingClientRect();
    return { x: clientX - box.left - node.clientLeft, y: clientY - box.top - node.clientTop };
  }

  function pinch(touches: TouchList): Pinch | undefined {
    if (touches.length !== 2) return;
    const [a, b] = [touches.item(0), touches.item(1)];
    if (!a || !b) return;
    return {
      distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
      center: local((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2),
    };
  }

  function flush() {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    const step = queued;
    queued = undefined;
    if (step) options.apply(step);
  }

  function queue(factor: number, from: ZoomPoint, to = from) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const start = options.zoom();
    const previous = queued?.factor ?? 1;
    const actual = officeZoom(start * previous * factor) / start / previous;
    if (actual === 1 && from.x === to.x && from.y === to.y) return;
    // 合并同一帧的缩放和位移，保留手势起点与最终中点。
    queued = {
      factor: previous * actual,
      from: queued?.from ?? from,
      to: queued ? {
        x: to.x + (queued.to.x - from.x) * actual,
        y: to.y + (queued.to.y - from.y) * actual,
      } : to,
    };
    frame ??= requestAnimationFrame(flush);
  }

  function finish() {
    flush();
    gesture = { type: 'idle' };
    options.active(false);
  }

  node.addEventListener('touchstart', (event) => {
    const two = pinch(event.touches);
    if (!two) return;
    event.preventDefault();
    clearTimeout(wheelEnd);
    gesture = { type: 'touch', pinch: two };
    options.active(true);
  }, cancelable);
  node.addEventListener('touchmove', (event) => {
    if (gesture.type !== 'touch') return;
    const two = pinch(event.touches);
    if (!two) return;
    event.preventDefault();
    queue(two.distance / gesture.pinch.distance, gesture.pinch.center, two.center);
    gesture = { type: 'touch', pinch: two };
  }, cancelable);
  node.addEventListener('touchend', (event) => {
    if (gesture.type === 'touch' && event.touches.length < 2) finish();
  }, passive);
  node.addEventListener('touchcancel', () => {
    if (gesture.type === 'touch') finish();
  }, passive);

  // Safari 触控板发 GestureEvent；Chromium 的缩放走带 Ctrl 的 wheel。
  node.addEventListener('gesturestart', (event) => {
    event.preventDefault();
    if (gesture.type === 'touch') return;
    clearTimeout(wheelEnd);
    gesture = { type: 'trackpad', scale: 1 };
    options.active(true);
  }, cancelable);
  node.addEventListener('gesturechange', (event) => {
    event.preventDefault();
    if (gesture.type !== 'trackpad') return;
    const change = event as SafariGestureEvent;
    queue(change.scale / gesture.scale, local(change.clientX, change.clientY));
    gesture = { type: 'trackpad', scale: change.scale };
  }, cancelable);
  node.addEventListener('gestureend', (event) => {
    event.preventDefault();
    if (gesture.type === 'trackpad') finish();
  }, cancelable);

  node.addEventListener('wheel', (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    if (gesture.type !== 'idle') return;
    options.active(true);
    const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? node.clientHeight : 1;
    queue(Math.exp(-event.deltaY * units * 0.008), local(event.clientX, event.clientY));
    clearTimeout(wheelEnd);
    wheelEnd = setTimeout(finish, 100);
  }, cancelable);

  node.addEventListener('keydown', (event) => {
    if (event.target !== node || event.altKey || gesture.type !== 'idle') return;
    const factor = event.key === '+' || event.key === '=' ? 1.25 : event.key === '-' ? 0.8 :
      event.key === '0' ? 1 / options.zoom() : undefined;
    if (factor === undefined) return;
    event.preventDefault();
    const center = { x: node.clientWidth / 2, y: node.clientHeight / 2 };
    queue(factor, center);
    flush();
  }, { signal: scope.signal });

  return { destroy() {
    scope.abort();
    clearTimeout(wheelEnd);
    if (frame !== undefined) cancelAnimationFrame(frame);
  } };
}

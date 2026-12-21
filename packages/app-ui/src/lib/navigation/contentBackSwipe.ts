import type { HostNavigation } from './hostBack';
import type { BackSwipePresentation } from './backSwipePresentation.svelte';
import { ownsHorizontalTouch } from './horizontalTouch';

const DIRECTION_SLOP = 7;
const MIN_FLICK_DISTANCE = 32;
const MAX_FLICK_DURATION_MS = 120;
const CANCEL_RETREAT = 14;

type Start = { id: number; x: number; y: number; time: number; commitDistance: number };
type Swipe =
  | { type: 'idle' }
  | { type: 'pending'; start: Start }
  | { type: 'horizontal'; start: Start; peak: number; preview: BackSwipePresentation | null };

/** Adds an in-app swipe without replacing the host's system Back action. */
export function installContentBackSwipe(
  document: Document,
  navigation: HostNavigation,
  beginPreview?: () => BackSwipePresentation | null,
): () => void {
  let swipe: Swipe = { type: 'idle' };
  let settling: BackSwipePresentation | null = null;
  function abort() {
    if (swipe.type === 'horizontal') {
      settling = swipe.preview;
      settling?.settle(null);
    }
    swipe = { type: 'idle' };
  }
  const selectionActive = () => document.getSelection()?.isCollapsed === false;

  function start(event: TouchEvent) {
    if (event.touches.length === 1) {
      settling?.cancel();
      settling = null;
    }
    abort();
    if (event.touches.length !== 1 || !navigation.canGoBack() || selectionActive()) return;
    const touch = event.touches[0]!;
    const width = document.documentElement.clientWidth;
    if (touch.clientX > width / 2 || event.composedPath().some(ownsHorizontalTouch)) return;
    swipe = {
      type: 'pending',
      start: {
        id: touch.identifier, x: touch.clientX, y: touch.clientY, time: event.timeStamp,
        commitDistance: Math.min(120, Math.max(64, width * 0.24)),
      },
    };
  }

  function move(event: TouchEvent) {
    if (swipe.type === 'idle') return;
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch?.identifier !== swipe.start.id ||
        event.defaultPrevented || !event.cancelable || selectionActive()) {
      abort();
      return;
    }
    if (swipe.type === 'pending') {
      const dx = touch.clientX - swipe.start.x;
      const dy = Math.abs(touch.clientY - swipe.start.y);
      if (Math.max(Math.abs(dx), dy) < DIRECTION_SLOP) return;
      // 先纵向或向左就整次让出；不能在滚动中拐向右后触发返回。
      if (dx < DIRECTION_SLOP || dx < dy * 1.25) {
        abort();
        return;
      }
      swipe = { type: 'horizontal', start: swipe.start, peak: 0, preview: beginPreview?.() ?? null };
    }
    const distance = touch.clientX - swipe.start.x;
    swipe.peak = Math.max(swipe.peak, distance);
    swipe.preview?.move(distance);
    event.preventDefault();
  }

  function end(event: TouchEvent) {
    const finished = swipe;
    swipe = { type: 'idle' };
    if (finished.type !== 'horizontal') return;
    const touch = Array.from(event.changedTouches).find(({ identifier }) => identifier === finished.start.id);
    if (!touch || event.touches.length !== 0 || selectionActive()) {
      finished.preview?.settle(null);
      return;
    }
    const dx = touch.clientX - finished.start.x;
    const dy = Math.abs(touch.clientY - finished.start.y);
    const flick = dx >= MIN_FLICK_DISTANCE && event.timeStamp - finished.start.time <= MAX_FLICK_DURATION_MS;
    const commit = dx >= dy && finished.peak - dx < CANCEL_RETREAT &&
      (flick || dx >= finished.start.commitDistance);
    if (finished.preview) {
      settling = finished.preview;
      finished.preview.settle(commit ? () => { navigation.back(); } : null);
    } else if (commit) {
      // Android 的边缘返回由系统处理；已取消的触摸不会走到这里。
      navigation.back();
    }
  }

  document.addEventListener('touchstart', start, { passive: true });
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', abort, { capture: true, passive: true });
  return () => {
    if (swipe.type === 'horizontal') swipe.preview?.cancel();
    settling?.cancel();
    document.removeEventListener('touchstart', start);
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', end);
    document.removeEventListener('touchcancel', abort, true);
  };
}

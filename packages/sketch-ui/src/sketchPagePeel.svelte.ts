import { onDestroy } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import {
  paperFoldLimits,
  paperReleaseIntent,
  paperRestoreFrame,
  paperTurnPose,
  paperTurnProgress,
  type PaperTurnPose,
} from './sketchPagePeel';
import type { FoldPage, FoldPoint } from './sketchPaperFold';

type Fold = { page: FoldPage; lift: FoldPoint };
type Drag = Fold & {
  type: 'dragging';
  pointer: number;
  origin: FoldPoint;
  button: HTMLButtonElement;
  limit: number;
  threshold: number;
  releaseIntent: ReturnType<typeof paperReleaseIntent>;
};
type Settle =
  | (Fold & { type: 'returning' })
  | (Fold & { type: 'turning'; progress: number })
  | (Fold & { type: 'restoring'; progress: number });
type Peel = { type: 'idle' } | Drag | Settle;
export type PaperTear = { type: 'command' } | { type: 'gesture'; pose: PaperTurnPose };

const RETURN_MS = 160;
const TURN_MS = 520;
const RESTORE_MS = 280;

/** Keeps the paper gesture separate from the drawing surface and its history. */
export function createSketchPagePeel(onTear: (tear: PaperTear, returnFocus: boolean) => void) {
  let state = $state.raw<Peel>({ type: 'idle' });
  let frame = 0;
  onDestroy(() => cancelAnimationFrame(frame));

  function settle(next: Settle, done: () => void) {
    if (prefersReducedMotion.current || (next.lift.x === 0 && next.lift.y === 0)) {
      state = { type: 'idle' };
      done();
      return;
    }
    const duration =
      next.type === 'turning' ? TURN_MS : next.type === 'restoring' ? RESTORE_MS : RETURN_MS;
    const started = performance.now();
    state = next;
    function advance(now: number) {
      if (now - started >= duration) {
        state = { type: 'idle' };
        frame = 0;
        done();
        return;
      }
      const elapsed = Math.max(0, (now - started) / duration);
      const remaining = (1 - elapsed) ** 1.65;
      state =
        next.type === 'turning'
          ? { ...next, progress: paperTurnProgress(elapsed) }
          : next.type === 'restoring'
            ? { ...next, ...paperRestoreFrame(next.lift, elapsed) }
            : { ...next, lift: { x: next.lift.x * remaining, y: next.lift.y * remaining } };
      frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
  }

  function follow(drag: Drag, event: PointerEvent): Drag {
    const right = event.clientX - drag.origin.x;
    const up = drag.origin.y - event.clientY;
    const releaseIntent = paperReleaseIntent(right, up, drag);
    if (right + up <= 0) return { ...drag, lift: { x: 0, y: 0 }, releaseIntent };
    const x = Math.max(0, right),
      y = Math.max(0, up);
    const scale = Math.min(1, drag.limit / ((x + y) / 2));
    return { ...drag, lift: { x: x * scale, y: -y * scale }, releaseIntent };
  }

  function returnPaper(drag: Drag) {
    settle({ type: 'returning', page: drag.page, lift: drag.lift }, () => {});
    if (drag.button.hasPointerCapture(drag.pointer))
      drag.button.releasePointerCapture(drag.pointer);
  }

  return {
    get state() {
      return state;
    },
    start(event: PointerEvent, page: FoldPage) {
      if (
        state.type !== 'idle' ||
        !event.isPrimary ||
        event.button !== 0 ||
        !(event.currentTarget instanceof HTMLButtonElement)
      )
        return false;
      event.preventDefault();
      const button = event.currentTarget;
      const { limit, threshold } = paperFoldLimits(page.width - page.corner.x, page.corner.y);
      button.setPointerCapture(event.pointerId);
      state = {
        type: 'dragging',
        pointer: event.pointerId,
        origin: { x: event.clientX, y: event.clientY },
        button,
        page,
        lift: { x: 0, y: 0 },
        limit,
        threshold,
        releaseIntent: 'return',
      };
      return true;
    },
    move(event: PointerEvent) {
      if (state.type === 'dragging' && state.pointer === event.pointerId)
        state = follow(state, event);
    },
    release(event: PointerEvent) {
      const drag = state;
      if (drag.type !== 'dragging' || drag.pointer !== event.pointerId) return;
      const release = follow(drag, event);
      if (release.releaseIntent === 'return') returnPaper(release);
      else {
        const wasFocused = document.activeElement === drag.button;
        settle({ type: 'turning', page: drag.page, lift: release.lift, progress: 0 }, () =>
          onTear({ type: 'gesture', pose: paperTurnPose(release.lift, drag.limit) }, wasFocused),
        );
      }
    },
    restore(page: FoldPage, pose: PaperTurnPose) {
      const { limit } = paperFoldLimits(page.width - page.corner.x, page.corner.y);
      const lift = { x: pose.normalizedLift.x * limit, y: pose.normalizedLift.y * limit };
      settle({ type: 'restoring', page, lift, progress: 1 }, () => {});
    },
    cancel(pointer?: number) {
      const drag = state;
      if (drag.type !== 'dragging' || (pointer !== undefined && drag.pointer !== pointer))
        return false;
      returnPaper(drag);
      return true;
    },
    reset() {
      const previous = state;
      cancelAnimationFrame(frame);
      frame = 0;
      state = { type: 'idle' };
      if (previous.type === 'dragging' && previous.button.hasPointerCapture(previous.pointer))
        previous.button.releasePointerCapture(previous.pointer);
    },
    activate(event: MouseEvent) {
      // 鼠标和触屏点按不清空；保留键盘和辅助技术的按钮激活入口。
      if (event.detail === 0 && state.type === 'idle')
        onTear({ type: 'command' }, document.activeElement === event.currentTarget);
    },
  };
}

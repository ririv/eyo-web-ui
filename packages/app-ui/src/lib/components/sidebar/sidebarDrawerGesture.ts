import type { DragOptions } from '@ririv/shared-kit';

/** 抽屉拖拽松手后的去向。 */
export type SidebarDrawerRelease = 'open' | 'close';
type DragActivation = Parameters<NonNullable<DragOptions['canActivate']>>[0];

/** 同一行的长按、会话引用与抽屉拖动共享起步容差。 */
export const SIDEBAR_DRAG_SLOP = 10;

export function canActivateSidebarReferenceDrag({ pointerType, deltaX, deltaY }: DragActivation) {
  return pointerType === 'mouse' || deltaX > Math.abs(deltaY);
}

export function canActivateSidebarDrawerDrag({ startTarget, deltaX }: DragActivation) {
  // 从会话行向右起拖留给引用；向左还是原来的收起手势。
  return deltaX <= 0 ||
    !(startTarget instanceof Element && startTarget.closest('[data-conversation-drag-source]'));
}

/** 松手前的水平速度超过它就按甩动方向决定去留，px/ms。 */
const FLING_VELOCITY = 0.4;
/** 没有明显甩动时，从起始状态拉动这个比例才切换。 */
const COMMIT_RATIO = 1 / 3;

/** 左侧稍内也能触发，给宿主优先处理屏幕最边缘的系统手势。 */
const EDGE_OPEN_WIDTH = 40;

export function canStartSidebarEdgeDrag(event: PointerEvent): boolean {
  if (event.clientX < 0 || event.clientX > EDGE_OPEN_WIDTH) return false;
  return (
    event.target instanceof Element &&
    !event.target.closest('button, a, input, textarea, select, [contenteditable], [role="slider"]')
  );
}

/**
 * 抽屉相对展开位置的水平位移，只在「完全收起」与「完全展开」之间跟手：
 * 往右拉不会把抽屉拉离左边缘，往左拉也不会越过完全收起的位置。
 */
export function clampSidebarDrawerOffset(offset: number, width: number): number {
  return Math.min(0, Math.max(-width, offset));
}

/** 根据起始状态、松手位置和速度，决定最终开合。 */
export function resolveSidebarDrawerRelease({
  from,
  offset,
  width,
  velocityX,
}: {
  from: SidebarDrawerRelease;
  /** 抽屉相对展开位置的水平位移，不大于 0。 */
  offset: number;
  width: number;
  /** 松手前一小段时间的水平速度，px/ms，向左为负。 */
  velocityX: number;
}): SidebarDrawerRelease {
  if (velocityX <= -FLING_VELOCITY) return 'close';
  if (velocityX >= FLING_VELOCITY) return 'open';
  if (from === 'close') return offset + width >= width * COMMIT_RATIO ? 'open' : 'close';
  return -offset >= width * COMMIT_RATIO ? 'close' : 'open';
}

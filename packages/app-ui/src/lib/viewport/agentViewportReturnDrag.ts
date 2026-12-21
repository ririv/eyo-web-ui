/**
 * 聊天窗口抓手拖回 Agent 副屏的几何与预览，交互参照 Ghostty 的窗格抓手：
 * 缩放后的窗口快照以指针为中心跟随，落入目标区才执行。
 * 与 Ghostty 不同的是落点直接对应副屏形态：下半区上部变成半屏卡片，底部一带变成底部栏，底部两角变成最小化图标。
 */

import {
  DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
  resolveAgentViewportCompactControlCenter,
  type AgentViewportCompactControlPlacement,
} from './agentViewportCompactControl';
import type { AgentViewportDockPanel } from '$lib/viewport/agentViewport.svelte';
import type { ViewportFrame } from '$lib/viewport/safeArea';

/** 快照缩放比例，与 Ghostty `SurfaceDragSource.previewScale` 一致。 */
export const RETURN_DRAG_PREVIEW_SCALE = 0.2;
/** 指针移动超过该距离才进入拖动，避免轻点误触发。 */
export const RETURN_DRAG_START_DISTANCE = 4;
/** 预览在跟手缩略图与停靠卡片之间变形的时长。 */
export const RETURN_DRAG_SNAP_DURATION_MS = 200;
/** 松手速度超过该值（px/s）才视为甩动。 */
export const RETURN_FLING_MIN_SPEED = 500;
/** 只用松手前这段时间内的指针轨迹估算速度，避免早先的停顿拉低速度。 */
export const RETURN_FLING_SAMPLE_WINDOW_MS = 100;
/** 与 UIScrollView 正常减速率一致，投射距离 = 速度 × rate / (1 - rate) / 1000。 */
const FLING_DECELERATION_RATE = 0.998;
/** 与 AgentViewportSurface 的 px-3、pb-[max(10px,安全区)]、max-w-3xl 对齐。 */
const DOCK_INSET_X = 12;
const DOCK_INSET_BOTTOM = 10;
const DOCK_MAX_WIDTH = 768;
const DOCK_HEIGHT_FACTOR = 0.45;
const DOCK_MAX_HEIGHT = 480;
/** 底部栏只有输入框，估算时取其单行高度。 */
const DOCK_BAR_HEIGHT = 96;
/** 视口底部这一比例内松手落成底部栏，其余下半区落成半屏。 */
const DOCK_BAR_ZONE_FACTOR = 0.2;
/** 角落放置区边长取视口短边的比例，并限制在上下限之间。 */
const CORNER_ZONE_FACTOR = 0.2;
const CORNER_ZONE_MIN = 64;
const CORNER_ZONE_MAX = 160;

type Point = { x: number; y: number };
type Box = { top: number; left: number; width: number; height: number };
type Size = { width: number; height: number };

/** 只有底部两角可以最小化，顶部两角留给标题栏等操作。 */
export type ReturnCorner = 'bottom-left' | 'bottom-right';
/** 放下后副屏的形态：底部栏或半屏停靠卡片，或最小化到某个角落的图标。 */
export type ReturnDropTarget =
  | { type: 'dock'; panel: AgentViewportDockPanel }
  | { type: 'corner'; corner: ReturnCorner };

/** 副屏模式下聊天卡片停靠在底部，因此窗口下半区即为放置区。 */
export function isInReturnDropZone(point: Point, box: Box): boolean {
  return (
    point.x >= box.left &&
    point.x <= box.left + box.width &&
    point.y >= box.top + box.height / 2 &&
    point.y <= box.top + box.height
  );
}

/** 指针落在哪个角落的最小化放置区；聊天页拖回与副屏卡片拖动共用。 */
export function resolveReturnCorner(point: Point, viewport: Size): ReturnCorner | null {
  const zone = Math.min(
    CORNER_ZONE_MAX,
    Math.max(CORNER_ZONE_MIN, Math.min(viewport.width, viewport.height) * CORNER_ZONE_FACTOR),
  );
  const left = point.x <= zone;
  const right = point.x >= viewport.width - zone;
  const bottom = point.y >= viewport.height - zone;
  if (!(left || right) || !bottom) return null;
  return left ? 'bottom-left' : 'bottom-right';
}

/** 角落优先于下半区，便于在底部两角直接最小化；下半区越靠底越接近底部栏。 */
export function resolveReturnDropTarget(point: Point, viewport: Size): ReturnDropTarget | null {
  const corner = resolveReturnCorner(point, viewport);
  if (corner) return { type: 'corner', corner };
  if (!isInReturnDropZone(point, { top: 0, left: 0, ...viewport })) return null;
  const bar = point.y >= viewport.height * (1 - DOCK_BAR_ZONE_FACTOR);
  return { type: 'dock', panel: bar ? 'composer' : 'currentTurn' };
}

export type PointerSample = Point & { time: number };

/** 用窗口内首尾两个采样估算松手速度（px/s）。 */
export function estimateReturnFlingVelocity(samples: readonly PointerSample[]): Point {
  const last = samples.at(-1);
  if (!last) return { x: 0, y: 0 };
  const first =
    samples.find((sample) => last.time - sample.time <= RETURN_FLING_SAMPLE_WINDOW_MS) ?? last;
  const elapsed = last.time - first.time;
  if (elapsed <= 0) return { x: 0, y: 0 };
  return { x: ((last.x - first.x) / elapsed) * 1000, y: ((last.y - first.y) / elapsed) * 1000 };
}

/**
 * 甩动时按减速曲线投射指针最终会滑到的位置，并限制在视口内；
 * 速度不足时返回 null，落点仍以松手位置为准。
 */
export function projectReturnFling(point: Point, velocity: Point, viewport: Size): Point | null {
  if (Math.hypot(velocity.x, velocity.y) < RETURN_FLING_MIN_SPEED) return null;
  const factor = FLING_DECELERATION_RATE / (1 - FLING_DECELERATION_RATE) / 1000;
  return {
    x: Math.min(viewport.width, Math.max(0, point.x + velocity.x * factor)),
    y: Math.min(viewport.height, Math.max(0, point.y + velocity.y * factor)),
  };
}

/** 角落对应最小化图标贴边停靠的位置。 */
export function returnCornerPlacement(corner: ReturnCorner): AgentViewportCompactControlPlacement {
  return {
    type: 'docked',
    edge: corner === 'bottom-left' ? 'left' : 'right',
    offsetRatio: 1,
  };
}

/** 最小化图标在角落的实际位置，与副屏紧凑控件使用同一套几何。 */
export function returnCornerRect(corner: ReturnCorner, viewport: ViewportFrame): Box {
  const geometry = DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY;
  const center = resolveAgentViewportCompactControlCenter(
    returnCornerPlacement(corner),
    viewport.width,
    viewport.height,
    geometry,
    viewport.safeArea,
  );
  return {
    left: center.x - geometry.width / 2,
    top: center.y - geometry.height / 2,
    width: geometry.width,
    height: geometry.height,
  };
}

/**
 * 副屏停靠卡片在对应形态下的位置。优先使用卡片上次处于该形态时的实测位置；
 * 视口尺寸变化后实测值失效，再按副屏布局估算。
 */
export function returnDockRect(
  viewport: ViewportFrame,
  panel: AgentViewportDockPanel,
  recorded: { box: Box; viewport: Size } | null = null,
): Box {
  if (
    recorded &&
    recorded.viewport.width === viewport.width &&
    recorded.viewport.height === viewport.height
  ) {
    return recorded.box;
  }
  const width = Math.min(viewport.width - DOCK_INSET_X * 2, DOCK_MAX_WIDTH);
  const height =
    panel === 'composer'
      ? DOCK_BAR_HEIGHT
      : Math.min(viewport.height * DOCK_HEIGHT_FACTOR, DOCK_MAX_HEIGHT);
  return {
    left: (viewport.width - width) / 2,
    top: viewport.height - Math.max(DOCK_INSET_BOTTOM, viewport.safeArea.bottom) - height,
    width,
    height,
  };
}

/** 完整聊天窗口落点：聊天页内容避开顶部状态栏与底部横条，预告也只占安全区内的部分。 */
export function returnWindowRect(viewport: ViewportFrame): Box {
  const { top, right, bottom, left } = viewport.safeArea;
  return {
    left,
    top,
    width: viewport.width - left - right,
    height: viewport.height - top - bottom,
  };
}

/**
 * card 为副屏停靠卡片，window 为铺满的完整聊天窗口，icon 为最小化图标。
 * placeholder 预告落点，只显示半透明色块；snapshot 用于放回原位，保留内容与真实界面无缝衔接。
 */
export type ReturnDragSnap = {
  shape: 'card' | 'window' | 'icon';
  box: Box;
  content: 'placeholder' | 'snapshot';
};

const SNAP_RADIUS: Record<ReturnDragSnap['shape'], string> = {
  card: 'var(--radius-composer)',
  window: 'var(--radius-composer)',
  icon: '9999px',
};

/** 预告落点时只显示半透明色块：落点处的真实界面才是内容，预览不再重复一份。 */
const SNAP_PLACEHOLDER_BACKGROUND = 'color-mix(in srgb, var(--color-bg-tertiary) 70%, transparent)';
/** 铺满预告向内收一圈，配合圆角与屏幕边缘区分开，一眼看出是落点预告而不是界面本身。 */
const WINDOW_SNAP_INSET = 8;
const PREVIEW_BACKGROUND = 'var(--color-main-content-background)';

export type ReturnDragPreview = {
  moveTo(point: Point): void;
  /** 传入落点时变形为对应形态；传 null 恢复为跟手缩略图。 */
  snapTo(snap: ReturnDragSnap | null): void;
  destroy(): void;
};

/** 克隆源窗口作为静态快照，缩放后挂到 body，避免受祖先层叠上下文影响。 */
export function createReturnDragPreview(
  source: HTMLElement,
  point: Point,
  { scale: previewScale = RETURN_DRAG_PREVIEW_SCALE }: { scale?: number } = {},
): ReturnDragPreview {
  const rect = source.getBoundingClientRect();
  const width = rect.width * previewScale;
  const height = rect.height * previewScale;

  const frame = document.createElement('div');
  frame.className = 'agent-viewport-return-drag-preview';
  frame.setAttribute('aria-hidden', 'true');
  frame.inert = true;
  Object.assign(frame.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: `${width}px`,
    height: `${height}px`,
    overflow: 'hidden',
    background: PREVIEW_BACKGROUND,
    boxShadow: '0 8px 24px rgb(0 0 0 / 0.18)',
    pointerEvents: 'none',
    zIndex: '100',
  });

  const clone = source.cloneNode(true) as HTMLElement;
  Object.assign(clone.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: '0',
    transform: `scale(${previewScale})`,
    transformOrigin: '0 0',
  });
  frame.append(clone);
  document.body.append(frame);
  copyScrollPositions(source, clone);
  clone.querySelector('[data-return-handle]')?.remove();

  let pointer = point;
  let snap: ReturnDragSnap | null = null;
  let transitionTimer: ReturnType<typeof setTimeout> | null = null;

  const render = () => {
    if (snap) {
      const inset = snap.shape === 'window' ? WINDOW_SNAP_INSET : 0;
      const box = {
        left: snap.box.left + inset,
        top: snap.box.top + inset,
        width: snap.box.width - inset * 2,
        height: snap.box.height - inset * 2,
      };
      // 卡片底部是输入栏，按宽度等比缩放后底边对齐，露出的正是最近的消息和输入栏。
      const scale = box.width / rect.width;
      const placeholder = snap.content === 'placeholder';
      Object.assign(frame.style, {
        width: `${box.width}px`,
        height: `${box.height}px`,
        borderRadius: SNAP_RADIUS[snap.shape],
        transform: `translate3d(${box.left}px, ${box.top}px, 0)`,
        background: placeholder ? SNAP_PLACEHOLDER_BACKGROUND : PREVIEW_BACKGROUND,
      });
      clone.style.transform = `translate3d(0, ${box.height - rect.height * scale}px, 0) scale(${scale})`;
      clone.style.opacity = placeholder ? '0' : '1';
      return;
    }
    // 与 Ghostty / macOS 原生标签拖动一致：指针位于预览中心。
    Object.assign(frame.style, {
      width: `${width}px`,
      height: `${height}px`,
      borderRadius: '0',
      transform: `translate3d(${pointer.x - width / 2}px, ${pointer.y - height / 2}px, 0)`,
      background: PREVIEW_BACKGROUND,
    });
    clone.style.transform = `scale(${previewScale})`;
    clone.style.opacity = '1';
  };

  const animateNextRender = () => {
    const transition = `${RETURN_DRAG_SNAP_DURATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    frame.style.transition = ['transform', 'width', 'height', 'border-radius', 'background-color']
      .map((property) => `${property} ${transition}`)
      .join(', ');
    clone.style.transition = `transform ${transition}, opacity ${transition}`;
    if (transitionTimer !== null) clearTimeout(transitionTimer);
    // 变形结束后撤掉过渡，否则跟手移动会被拖慢。
    transitionTimer = setTimeout(() => {
      frame.style.transition = '';
      clone.style.transition = '';
      transitionTimer = null;
    }, RETURN_DRAG_SNAP_DURATION_MS);
  };

  render();

  return {
    moveTo(next) {
      pointer = next;
      if (!snap) render();
    },
    snapTo(next) {
      if (sameSnap(snap, next)) return;
      snap = next;
      animateNextRender();
      render();
    },
    destroy() {
      if (transitionTimer !== null) clearTimeout(transitionTimer);
      frame.remove();
    },
  };
}

function sameSnap(a: ReturnDragSnap | null, b: ReturnDragSnap | null): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.shape === b.shape &&
    a.content === b.content &&
    a.box.left === b.box.left &&
    a.box.top === b.box.top &&
    a.box.width === b.box.width &&
    a.box.height === b.box.height
  );
}

/** cloneNode 不复制滚动位置；克隆与源结构一致，按顺序同步即可。 */
function copyScrollPositions(source: HTMLElement, clone: HTMLElement) {
  const clones = clone.querySelectorAll<HTMLElement>('*');
  source.querySelectorAll<HTMLElement>('*').forEach((element, index) => {
    if (element.scrollTop === 0 && element.scrollLeft === 0) return;
    const target = clones[index];
    if (!target) return;
    target.scrollTop = element.scrollTop;
    target.scrollLeft = element.scrollLeft;
  });
}

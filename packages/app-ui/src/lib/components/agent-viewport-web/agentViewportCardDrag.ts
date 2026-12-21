/**
 * 副屏卡片抓手拖动分两段：
 * - 起步时像底部抽屉：当前轮次区域随手指拉开或收起，松手按速度或是否过半决定展开状态；
 * - 横向拖开或拉满后继续拖，只移动聊天卡片。角落收成聊天图标，下半区停靠，上半区放回原位。
 */

import {
  projectReturnFling,
  resolveReturnDropTarget,
  type ReturnCorner,
} from '$lib/viewport/agentViewportReturnDrag';
import type { AgentViewportDockPanel } from '$lib/viewport/agentViewport.svelte';

/** 卡片本身不大，缩略图比聊天窗口的缩放比例大一些，仍能辨认内容。 */
export const CARD_DRAG_PREVIEW_SCALE = 0.5;

type Point = { x: number; y: number };
type Size = { width: number; height: number };

export type CardDropTarget =
  | { type: 'cancel' }
  | { type: 'corner'; corner: ReturnCorner }
  | { type: 'dock'; panel: AgentViewportDockPanel };

/** 角落优先；下半区分成半屏和底部栏，上半区没有停靠位置。 */
export function resolveCardDropTarget(point: Point, viewport: Size): CardDropTarget {
  return resolveReturnDropTarget(point, viewport) ?? { type: 'cancel' };
}

/** 甩动时以减速投射的落点为准，否则以松手位置为准；velocity 单位 px/s。 */
export function resolveCardReleaseTarget(
  point: Point,
  velocity: Point,
  viewport: Size,
): CardDropTarget {
  return resolveCardDropTarget(projectReturnFling(point, velocity, viewport) ?? point, viewport);
}

/** 抽屉段横向拖开、或拉满后继续上拉超过这段距离，就脱离成缩略图。 */
const CARD_DETACH_DISTANCE = 48;
/** 抽屉段松手时竖直速度超过它（px/ms）按方向切换，否则看拉开是否过半。 */
const CARD_SHEET_COMMIT_VELOCITY = 0.4;

/** 抽屉拉开的高度：跟手，限制在收起与完全展开之间。 */
export function cardSheetHeight(startHeight: number, deltaY: number, maxHeight: number) {
  return Math.max(0, Math.min(maxHeight, startHeight - deltaY));
}

/**
 * 抽屉段是否该脱离成缩略图：横向拖开、进入角落，或拉满后继续上拉一段。
 * 拉满之前即使指针已到上半区也不脱离，否则高卡片永远拉不满。
 */
export function shouldDetachCard(
  point: Point,
  delta: Point,
  viewport: Size,
  sheet: { startHeight: number; maxHeight: number },
) {
  if (Math.abs(delta.x) > CARD_DETACH_DISTANCE) return true;
  if (resolveCardDropTarget(point, viewport).type === 'corner') return true;
  const overpull = sheet.startHeight - delta.y - sheet.maxHeight;
  return overpull > CARD_DETACH_DISTANCE;
}

/** 抽屉松手后的展开状态；velocityY 单位 px/ms。 */
export function resolveCardSheetRelease(
  height: number,
  maxHeight: number,
  velocityY: number,
): 'composer' | 'currentTurn' {
  if (velocityY < -CARD_SHEET_COMMIT_VELOCITY) return maxHeight > 0 ? 'currentTurn' : 'composer';
  if (velocityY > CARD_SHEET_COMMIT_VELOCITY) return 'composer';
  return maxHeight > 0 && height > maxHeight / 2 ? 'currentTurn' : 'composer';
}

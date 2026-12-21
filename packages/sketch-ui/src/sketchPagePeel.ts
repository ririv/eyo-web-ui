import type { FoldPage, FoldPoint } from './sketchPaperFold';

export type PaperTurnPose = { normalizedLift: FoldPoint };

/** Measures the inward corner pull along the page diagonal, in CSS pixels. */
export function paperFoldDistance(right: number, up: number, limit: number) {
  return Math.max(0, Math.min(limit, (right + up) / 2));
}

export function paperFoldLimits(width: number, height: number) {
  const shortSide = Math.min(width, height);
  const limit = shortSide * 0.65;
  return { limit, threshold: Math.min(limit, Math.max(42, Math.min(100, shortSide * 0.22))) };
}

export function paperReleaseIntent(
  right: number,
  up: number,
  { limit, threshold }: ReturnType<typeof paperFoldLimits>,
): 'return' | 'turn' {
  return paperFoldDistance(right, up, limit) < threshold ? 'return' : 'turn';
}

/** Eases the released sheet into motion and settles it at the end of the turn. */
export function paperTurnProgress(t: number) {
  return t * t * (3 - 2 * t) + 0.4 * t * (1 - t) ** 2;
}

export function paperTurnPose(lift: FoldPoint, limit: number): PaperTurnPose {
  return { normalizedLift: { x: lift.x / limit, y: lift.y / limit } };
}

/** Restores the original turn direction against the current canvas size. */
export function resolvePaperTurnLift(page: FoldPage, { normalizedLift }: PaperTurnPose): FoldPoint {
  const { limit } = paperFoldLimits(page.width - page.corner.x, page.corner.y);
  return { x: normalizedLift.x * limit, y: normalizedLift.y * limit };
}

export function paperRestoreFrame(lift: FoldPoint, t: number) {
  // 翻回原来的折角后继续压平，不在最后一帧突然抹掉余下的折角。
  const flatten = 0.22;
  const distance = 1 - (1 + flatten) * paperTurnProgress(t);
  const scale = Math.max(0, Math.min(1, 1 + distance / flatten));
  return { progress: Math.max(0, distance), lift: { x: lift.x * scale, y: lift.y * scale } };
}

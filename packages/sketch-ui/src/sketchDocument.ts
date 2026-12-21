import { getStroke } from 'perfect-freehand';
import type { PaperTurnPose } from './sketchPagePeel';

export const PAPER = { width: 960, height: 720 };
export const STANDARD_INK_WIDTH = 5;
export const INK = {
  white: '#FFFFFF',
  black: '#202124',
  slate: '#6B7280',
  brown: '#92400E',
  red: '#DC2626',
  orange: '#F97316',
  amber: '#F59E0B',
  green: '#16A34A',
  teal: '#0D9488',
  cyan: '#06B6D4',
  blue: '#2563EB',
  indigo: '#4F46E5',
  violet: '#9333EA',
  pink: '#DB2777',
} as const;
export type Ink = `#${string}`;
export type Point = [x: number, y: number, pressure: number];
export type SketchShape =
  | 'line'
  | 'arrow'
  | 'doubleArrow'
  | 'rectangle'
  | 'ellipse'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'heart';
export type SketchTool = 'select' | 'pen' | 'text' | 'eraser' | SketchShape;
export type StrokeMark = { id: string; color: Ink; width?: number } & (
  | { type: 'pen'; points: Point[]; pressure: 'real' | 'simulated' }
  | { type: SketchShape; from: Point; to: Point }
);
export type TextMark = {
  type: 'text';
  id: string;
  color: Ink;
  at: Point;
  text: string;
  fontSize: number;
};
export type Mark = StrokeMark | TextMark;
export type Sheet = readonly Mark[];

export function moveSketchMark(mark: Mark, dx: number, dy: number): Mark {
  const offset = ([x, y, pressure]: Point): Point => [x + dx, y + dy, pressure];
  if (mark.type === 'text') return { ...mark, at: offset(mark.at) };
  if (mark.type === 'pen') return { ...mark, points: mark.points.map(offset) };
  return { ...mark, from: offset(mark.from), to: offset(mark.to) };
}

export function shapeBounds(from: Point, to: Point) {
  return {
    x: Math.min(from[0], to[0]),
    y: Math.min(from[1], to[1]),
    width: Math.abs(to[0] - from[0]),
    height: Math.abs(to[1] - from[1]),
  };
}

export function canCommitShape(type: SketchShape, from: Point, to: Point) {
  const { width, height } = shapeBounds(from, to);
  switch (type) {
    case 'line':
    case 'arrow':
    case 'doubleArrow':
      return width > 0 || height > 0;
    case 'rectangle':
    case 'ellipse':
    case 'triangle':
    case 'diamond':
    case 'star':
    case 'heart':
      return width > 0 && height > 0;
  }
}

export function inkOutline(mark: Extract<Mark, { type: 'pen' }>, complete: boolean) {
  return getStroke(mark.points, {
    size: mark.width ?? STANDARD_INK_WIDTH,
    thinning: 0.55,
    simulatePressure: mark.pressure === 'simulated',
    last: complete,
  }).flat();
}

export type SketchHistoryAction = { type: 'edit' } | { type: 'page-turn'; pose: PaperTurnPose };
type SketchStep = { before: Sheet; after: Sheet; action: SketchHistoryAction };

export function createSketchHistory(initial: Sheet) {
  let present = initial;
  const past: SketchStep[] = [];
  const future: SketchStep[] = [];
  return {
    commit(next: Sheet, action: SketchHistoryAction = { type: 'edit' }) {
      if (next === present) return present;
      past.push({ before: present, after: next, action });
      present = next;
      future.length = 0;
      return present;
    },
    undo() {
      const step = past.pop();
      if (!step) return null;
      future.push(step);
      present = step.before;
      return { sheet: present, action: step.action };
    },
    redo() {
      const step = future.pop();
      if (!step) return null;
      past.push(step);
      present = step.after;
      return { sheet: present, action: step.action };
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
  };
}

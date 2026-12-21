import type { Point } from './sketchDocument';
import type { SketchViewport } from './sketchViewport';

export const SKETCH_TEXT_FAMILY = 'system-ui, sans-serif';
export const SKETCH_TEXT_LINE_HEIGHT = 1.2;
export const SKETCH_TEXT_INSET = 6;

let measuringContext: CanvasRenderingContext2D | null = null;
export function measureSketchTextLine(text: string, fontSize: number) {
  measuringContext ??= document.createElement('canvas').getContext('2d');
  if (!measuringContext) throw new Error('无法测量画板文字');
  measuringContext.font = `${fontSize}px ${SKETCH_TEXT_FAMILY}`;
  return measuringContext.measureText(text).width;
}

export function sketchTextSize(
  text: string,
  fontSize: number,
  measureLine: (text: string, fontSize: number) => number = measureSketchTextLine,
) {
  const lines = text.split('\n');
  let width = 0;
  for (const line of lines) width = Math.max(width, measureLine(line, fontSize));
  return { width, height: lines.length * fontSize * SKETCH_TEXT_LINE_HEIGHT };
}

export function sketchTextFrame(
  view: SketchViewport,
  at: Point,
  fontSize: number,
  size: { width: number; height: number },
) {
  // 空稿只留一个字位；有内容后宽度跟随最长一行，另留出插入光标的宽度。
  const width = Math.ceil((size.width || fontSize / 2) * view.scale) + 2;
  const height = Math.ceil(size.height * view.scale);
  const inset = SKETCH_TEXT_INSET;
  const x = Math.max(
    inset + 2,
    Math.min((at[0] - view.x) * view.scale, view.width - width - inset - 2),
  );
  const y = Math.max(
    inset + 2,
    Math.min((at[1] - view.y) * view.scale, view.height - height - inset - 2),
  );
  return { x, y, width, height };
}

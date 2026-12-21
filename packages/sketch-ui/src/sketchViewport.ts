import { PAPER, type Point, type Sheet } from './sketchDocument';
import { sketchTextSize } from './sketchTextFrame';

export type SketchViewport = { width: number; height: number; scale: number; x: number; y: number };

export function fitSketchViewport(
  size: { width: number; height: number },
  sheet: Sheet,
  measureText = sketchTextSize,
): SketchViewport {
  let left = 0;
  let top = 0;
  let right = PAPER.width;
  let bottom = PAPER.height;
  // 给粗线和箭头留出余量，旋转窗口时也能看到原来画在边缘的内容。
  const margin = 16;
  function include(point: Point) {
    left = Math.min(left, point[0] - margin);
    top = Math.min(top, point[1] - margin);
    right = Math.max(right, point[0] + margin);
    bottom = Math.max(bottom, point[1] + margin);
  }
  for (const mark of sheet) {
    if (mark.type === 'pen') mark.points.forEach(include);
    else if (mark.type === 'text') {
      include(mark.at);
      const { width, height } = measureText(mark.text, mark.fontSize);
      include([mark.at[0] + width, mark.at[1] + height, 0]);
    } else {
      include(mark.from);
      include(mark.to);
    }
  }
  const scale = Math.min(size.width / (right - left), size.height / (bottom - top));
  return {
    ...size,
    scale,
    x: (left + right - size.width / scale) / 2,
    y: (top + bottom - size.height / scale) / 2,
  };
}

export function sketchPoint(
  view: SketchViewport,
  bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  event: { clientX: number; clientY: number; pressure: number },
): Point {
  const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
  const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
  return [
    view.x + (x * view.width) / view.scale,
    view.y + (y * view.height) / view.scale,
    event.pressure,
  ];
}

export function pointOnViewport(view: SketchViewport, point: Point) {
  return { x: (point[0] - view.x) * view.scale, y: (point[1] - view.y) * view.scale };
}

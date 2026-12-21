export type EraserPoint = { x: number; y: number };

/** Searches the circular footprint swept between two samples on Konva's hit bitmap. */
export function visitSketchEraserHits(
  bitmap: { width: number; height: number; pixelRatio: number },
  context: Pick<CanvasRenderingContext2D, 'getImageData'>,
  from: EraserPoint,
  to: EraserPoint,
  diameter: number,
  visit: (key: number) => void,
) {
  const { width, height, pixelRatio } = bitmap;
  const radius = (diameter * pixelRatio) / 2;
  const x0 = from.x * pixelRatio;
  const y0 = from.y * pixelRatio;
  const x1 = to.x * pixelRatio;
  const y1 = to.y * pixelRatio;
  const left = Math.max(0, Math.floor(Math.min(x0, x1) - radius));
  const top = Math.max(0, Math.floor(Math.min(y0, y1) - radius));
  const columns = Math.min(width, Math.ceil(Math.max(x0, x1) + radius)) - left;
  const rows = Math.min(height, Math.ceil(Math.max(y0, y1) + radius)) - top;
  if (columns <= 0 || rows <= 0) return;

  const { data } = context.getImageData(left, top, columns, rows);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lengthSquared = dx * dx + dy * dy;
  const radiusSquared = radius * radius;
  const visited = new Set<number>();
  for (let y = 0, index = 0; y < rows; y++) {
    const py = top + y + 0.5 - y0;
    for (let x = 0; x < columns; x++, index += 4) {
      // 命中画布里的半透明边缘是混色，不对应任何绘图对象。
      if (data[index + 3] !== 255) continue;
      const key = (data[index] << 16) | (data[index + 1] << 8) | data[index + 2];
      if (visited.has(key)) continue;
      const px = left + x + 0.5 - x0;
      const t = lengthSquared ? Math.min(1, Math.max(0, (px * dx + py * dy) / lengthSquared)) : 0;
      if ((px - t * dx) ** 2 + (py - t * dy) ** 2 > radiusSquared) continue;
      visited.add(key);
      visit(key);
    }
  }
}

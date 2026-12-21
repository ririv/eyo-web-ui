import type { CanvasJob, CanvasSize } from './previewSession';

/** Limit the backing store, without changing the requested CSS dimensions. */
export function canvasPixelRatio(width: number, height: number, pixelRatio: number, maxPixels = 12_000_000): number {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Office 预览画布尺寸无效');
  }
  return Math.min(pixelRatio, 4096 / Math.max(width, height), Math.sqrt(maxPixels / (width * height)));
}

export async function paintCanvasFrame(
  canvas: HTMLCanvasElement,
  draw: CanvasJob,
  zoomForSize: (size: CanvasSize) => number,
  signal: AbortSignal,
  maxPixels?: number,
): Promise<void> {
  const frame: {
    cssSize?: CanvasSize;
    buffer?: HTMLCanvasElement | OffscreenCanvas;
  } = {};
  try {
    await draw({
      signal,
      canvasOutput: {
        scale(width, height) {
          const zoom = zoomForSize({ width, height });
          frame.cssSize = { width: width * zoom, height: height * zoom };
          return zoom * canvasPixelRatio(frame.cssSize.width, frame.cssSize.height, window.devicePixelRatio, maxPixels);
        },
        accept(source) { frame.buffer = source; },
      },
    });
    signal.throwIfAborted();
    const { buffer, cssSize } = frame;
    if (!buffer || !cssSize) throw new Error('BetterOffice 没有交付已绘制的画布');
    // 只在完整绘制成功后替换前景；快速滚动和翻页不会被旧帧覆盖。
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    canvas.style.width = `${cssSize.width}px`;
    canvas.style.height = `${cssSize.height}px`;
    const visible = canvas.getContext('2d');
    if (!visible) throw new Error('Office 预览无法显示 Canvas');
    visible.drawImage(buffer, 0, 0);
  } finally {
    if (frame.buffer) {
      frame.buffer.width = 0;
      frame.buffer.height = 0;
    }
  }
}

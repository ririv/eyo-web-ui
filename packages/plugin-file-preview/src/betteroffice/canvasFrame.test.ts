// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { canvasPixelRatio, paintCanvasFrame } from './canvasFrame';

describe('canvasPixelRatio', () => {
  it('保留正常预览的设备像素比例', () => {
    expect(canvasPixelRatio(632, 817, 3)).toBe(3);
  });

  it('限制长页的画布边长', () => {
    expect(8000 * canvasPixelRatio(8000, 500, 3)).toBe(4096);
  });

  it('限制放大后画布的总像素量', () => {
    const edge = 4000 * canvasPixelRatio(4000, 4000, 3);
    expect(edge * edge).toBeCloseTo(12_000_000);
  });
});

describe('paintCanvasFrame', () => {
  function targetCanvas() {
    const drawImage = vi.fn();
    const canvas = { width: 1, height: 1, style: {}, getContext: () => ({ drawImage }) };
    return { canvas: canvas as unknown as HTMLCanvasElement, drawImage };
  }

  it('按视口尺寸接收引擎画布', async () => {
    const { canvas, drawImage } = targetCanvas();
    const buffer = { width: 600, height: 800 } as OffscreenCanvas;
    await paintCanvasFrame(canvas, async ({ canvasOutput }) => {
      canvasOutput.scale(1200, 1600);
      canvasOutput.accept(buffer);
    }, () => 0.5, new AbortController().signal);
    expect(canvas.style).toEqual({ width: '600px', height: '800px' });
    expect(drawImage).toHaveBeenCalledWith(buffer, 0, 0);
  });

  it('取消后释放旧画布，但不覆盖当前画面', async () => {
    const { canvas, drawImage } = targetCanvas();
    const buffer = { width: 600, height: 800 } as OffscreenCanvas;
    const controller = new AbortController();
    await expect(paintCanvasFrame(canvas, async ({ canvasOutput }) => {
      canvasOutput.scale(600, 800);
      canvasOutput.accept(buffer);
      controller.abort();
    }, () => 1, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(drawImage).not.toHaveBeenCalled();
    expect(buffer.width).toBe(0);
  });
});

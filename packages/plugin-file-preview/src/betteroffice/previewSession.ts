import { configureFontCdn } from '@betteroffice/fonts';
import type { OfficeFormat } from '../components/office/officePackage';

export type CanvasSize = { width: number; height: number };
export type SheetViewport = CanvasSize & { x: number; y: number };
/** Output contract of the pinned BetterOffice renderer patch. */
export type CanvasOutput = {
  scale(width: number, height: number): number;
  accept(canvas: HTMLCanvasElement | OffscreenCanvas): void;
};
export type CanvasJob = (options: { canvasOutput: CanvasOutput; signal: AbortSignal }) => Promise<unknown>;

export type PreviewSession =
  | { type: 'pages'; sizes: readonly CanvasSize[]; frame(page: number): CanvasJob; dispose(): void }
  | {
      type: 'sheets';
      names: readonly string[];
      size(sheet: number): CanvasSize;
      frame(sheet: number, viewport: SheetViewport): CanvasJob;
      dispose(): void;
    };

export async function openBetterOffice(format: OfficeFormat, bytes: Uint8Array, signal: AbortSignal): Promise<PreviewSession> {
  // 字体与文档都留在本机；复用引擎原有的导出排版和绘制。
  configureFontCdn({ baseUrl: false });
  switch (format) {
    case 'docx': return (await import('./wordCanvas')).openWordCanvas(bytes, signal);
    case 'xlsx': return (await import('./sheetCanvas')).openSheetCanvas(bytes, signal);
    case 'pptx': return (await import('./slideCanvas')).openSlideCanvas(bytes, signal);
  }
}

import { initWasm, openWorkbook } from '@betteroffice/xlsx';
import type { PreviewSession } from './previewSession';

export async function openSheetCanvas(bytes: Uint8Array, signal: AbortSignal): Promise<PreviewSession> {
  await initWasm();
  signal.throwIfAborted();
  const workbook = openWorkbook(bytes, { recalculate: 'stale' });
  try {
    const names = workbook.sheetInfo().sheetNames;
    if (!names.length) throw new Error('Excel 文档没有可预览的工作表');
    return {
      type: 'sheets',
      names,
      size(sheet) {
        const info = workbook.sheetInfoFor(sheet);
        return { width: info.contentWidth, height: info.contentHeight };
      },
      frame: (sheet, viewport) => (output) => {
        const settings = { ...output, scale: output.canvasOutput.scale(viewport.width, viewport.height) };
        return workbook.renderPng({ sheet, viewport }, settings);
      },
      dispose: () => workbook.dispose(),
    };
  } catch (error) {
    workbook.dispose();
    throw error;
  }
}

import { setRemoteFontProvider } from '@betteroffice/docx';
import { createYrsSession } from '@betteroffice/docx/yrs';
import type { CanvasSize, PreviewSession } from './previewSession';

export async function openWordCanvas(bytes: Uint8Array, signal: AbortSignal): Promise<PreviewSession> {
  setRemoteFontProvider('off');
  const document = await createYrsSession();
  try {
    signal.throwIfAborted();
    document.openDocx(bytes, true);
    // 直接取同一导出排版中的页尺寸；这里只读元数据，不画任何页。
    const layout: { sizes?: readonly CanvasSize[] } = {};
    const metadata = { signal, describePages: (sizes: readonly CanvasSize[]) => { layout.sizes = sizes; } };
    await document.renderPng({ page: 0 }, metadata);
    signal.throwIfAborted();
    if (!layout.sizes?.length) throw new Error('Word 文档没有可预览的页面');
    return {
      type: 'pages',
      sizes: layout.sizes,
      frame: (page) => (output) => document.renderPng({ page }, output),
      dispose: () => document.destroy(),
    };
  } catch (error) {
    document.destroy();
    throw error;
  }
}

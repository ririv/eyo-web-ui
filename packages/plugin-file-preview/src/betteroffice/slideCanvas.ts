import { initWasm, openPresentation } from '@betteroffice/pptx';
import type { PreviewSession } from './previewSession';

export async function openSlideCanvas(bytes: Uint8Array, signal: AbortSignal): Promise<PreviewSession> {
  await initWasm();
  signal.throwIfAborted();
  const presentation = openPresentation(bytes);
  try {
    const { slides, widthEmu, heightEmu } = presentation.snapshot();
    if (!slides.length) throw new Error('PowerPoint 文档没有可预览的幻灯片');
    // PowerPoint 的整个演示文稿共用页尺寸；96 dpi 下每像素为 9525 EMU。
    const size = { width: widthEmu / 9525, height: heightEmu / 9525 };
    return {
      type: 'pages',
      sizes: slides.map(() => size),
      frame: (slide) => (output) => presentation.renderPng({ slide }, output),
      dispose: () => presentation.dispose(),
    };
  } catch (error) {
    presentation.dispose();
    throw error;
  }
}

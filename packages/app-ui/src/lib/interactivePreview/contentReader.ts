export type InteractivePreviewReader = (path: string, signal: AbortSignal) => Promise<string>;
export const HTML_PREVIEW_MAX_BYTES = 1024 * 1024;

/** 文件解析属于宿主；读取出的文本才进入沙箱，文件 URL 不传给页面。 */
export function createInteractivePreviewReader(
  resolve: (path: string) => Promise<{ url: string; mimeType: string } | null>,
): InteractivePreviewReader {
  return async (path, signal) => {
    const descriptor = await resolve(path);
    signal.throwIfAborted();
    if (!descriptor || descriptor.mimeType.split(';')[0] !== 'text/html')
      throw new Error('Unsupported HTML preview');
    const response = await fetch(descriptor.url, { signal, credentials: 'omit' });
    if (!response.ok || !response.body) throw new Error('HTML preview read failed');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > HTML_PREVIEW_MAX_BYTES) throw new Error('HTML preview exceeds 1 MiB');
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  };
}

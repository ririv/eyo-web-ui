import { afterEach, expect, it, vi } from 'vitest';
import { createInteractivePreviewReader, HTML_PREVIEW_MAX_BYTES } from './contentReader';
afterEach(() => vi.unstubAllGlobals());
it('按需读取 UTF-8 HTML，不携带宿主凭据', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response('<p>你好</p>'));
  vi.stubGlobal('fetch', fetchMock);
  const read = createInteractivePreviewReader(async () => ({
    url: 'http://localhost/preview',
    mimeType: 'text/html',
  }));
  expect(await read('/demo.html', new AbortController().signal)).toBe('<p>你好</p>');
  expect(fetchMock.mock.calls[0]![1]).toMatchObject({ credentials: 'omit' });
});
it('拒绝过大文件及非 HTML，并停止后续读取', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response('a'.repeat(HTML_PREVIEW_MAX_BYTES + 1))),
  );
  const read = createInteractivePreviewReader(async () => ({
    url: 'http://localhost/preview',
    mimeType: 'text/html',
  }));
  await expect(read('/demo.html', new AbortController().signal)).rejects.toThrow('1 MiB');
  const wrong = createInteractivePreviewReader(async () => ({
    url: 'http://localhost/preview',
    mimeType: 'image/png',
  }));
  await expect(wrong('/demo.html', new AbortController().signal)).rejects.toThrow('Unsupported');
});
it('关闭期间解析完成时不继续请求文件', async () => {
  const controller = new AbortController();
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const read = createInteractivePreviewReader(async () => {
    controller.abort();
    return { url: 'http://localhost/preview', mimeType: 'text/html' };
  });
  await expect(read('/demo.html', controller.signal)).rejects.toThrow();
  expect(fetchMock).not.toHaveBeenCalled();
});

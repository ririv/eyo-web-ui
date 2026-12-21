import { describe, expect, it, vi } from 'vitest';
import { consumeWholeFile } from './wholeFileDownload';

describe('整文件下载', () => {
  it('按收到的字节数上报，不假装已经读完', async () => {
    const onProgress = vi.fn();
    const consume = vi.fn();
    const signal = new AbortController().signal;
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const response = new Response(new ReadableStream({ start(controller) { stream = controller; } }), {
      headers: { 'Content-Length': '10' },
    });
    const download = consumeWholeFile(response, consume, { signal, onProgress });
    stream.enqueue(new Uint8Array(4));
    await vi.waitFor(() => expect(onProgress).toHaveBeenLastCalledWith({ type: 'known', received: 4, total: 10 }));
    expect(consume).toHaveBeenCalledTimes(1);
    stream.enqueue(new Uint8Array(6));
    stream.close();
    await download;
    expect(onProgress).toHaveBeenLastCalledWith({ type: 'known', received: 10, total: 10 });
  });

  it.each([{}, { 'Content-Length': '27', 'Content-Encoding': 'gzip' }])(
    '缺少可用的总字节数时只报告已读字节',
    async (headers) => {
      const onProgress = vi.fn();
      const signal = new AbortController().signal;
      await consumeWholeFile(new Response('abc', { headers }), () => {}, { signal, onProgress });
      expect(onProgress.mock.calls).toEqual([
        [{ type: 'unknown', received: 0 }], [{ type: 'unknown', received: 3 }],
      ]);
    },
  );

  it('取消时释放读取，不再上报进度', async () => {
    const controller = new AbortController();
    const cancel = vi.fn();
    const onProgress = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    const download = consumeWholeFile(new Response(body), () => {}, { signal: controller.signal, onProgress });
    controller.abort();
    await expect(download).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancel).toHaveBeenCalledOnce();
    expect(onProgress).toHaveBeenCalledOnce();
    expect(body.locked).toBe(false);
  });

  it('拒绝把范围响应当作整文件', async () => {
    const onProgress = vi.fn();
    const signal = new AbortController().signal;
    await expect(consumeWholeFile(new Response('ab', {
      status: 206, headers: { 'Content-Range': 'bytes 2-3/10' },
    }), () => {}, { signal, onProgress })).rejects.toThrow('未返回完整文件');
    expect(onProgress).not.toHaveBeenCalled();
  });
});

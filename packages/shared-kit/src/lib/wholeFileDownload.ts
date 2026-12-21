export type WholeFileDownloadProgress =
  | { type: 'known'; received: number; total: number }
  | { type: 'unknown'; received: number };

function responseLength(response: Response): number | undefined {
  const encoding = response.headers.get('Content-Encoding');
  if (encoding && encoding.toLowerCase() !== 'identity') return undefined;
  const length = response.headers.get('Content-Length');
  const total = length === null ? NaN : Number(length);
  return Number.isSafeInteger(total) && total > 0 ? total : undefined;
}

/** Consumes one whole-file response and reports bytes delivered to the reader. */
export async function consumeWholeFile(
  response: Response,
  consume: (chunk: Uint8Array) => void,
  { signal, onProgress }: {
    signal: AbortSignal;
    onProgress: (progress: WholeFileDownloadProgress) => void;
  },
): Promise<void> {
  signal.throwIfAborted();
  if (!response.ok || response.status === 206 || response.headers.has('Content-Range')) {
    throw new Error('未返回完整文件');
  }
  let received = 0;
  const total = responseLength(response);
  function report() {
    onProgress(total !== undefined && received <= total
      ? { type: 'known', received, total }
      : { type: 'unknown', received });
  }
  report();
  signal.throwIfAborted();
  const reader = response.body?.getReader();
  if (!reader) return;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  let complete = false;
  signal.addEventListener('abort', cancel, { once: true });
  try {
    for (;;) {
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) {
        complete = true;
        return;
      }
      consume(chunk.value);
      signal.throwIfAborted();
      received += chunk.value.byteLength;
      report();
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    if (!complete && !signal.aborted) cancel();
    reader.releaseLock();
  }
}

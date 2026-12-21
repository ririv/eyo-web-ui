import { describe, expect, it, vi } from 'vitest';
import type { AppServerThreadSearchResponse } from '@ririv/codex-api';
import { dispatchThreadSearchPartial, openThreadSearchRequest } from './thread-search';

describe('历史搜索 RPC 生命周期', () => {
  it('按请求 ID 分发增量，最终响应或取消后不再分发', async () => {
    const first = Promise.withResolvers<AppServerThreadSearchResponse>();
    const second = Promise.withResolvers<AppServerThreadSearchResponse>();
    const listener1 = vi.fn();
    const listener2 = vi.fn();
    const cancel1 = vi.fn(async () => ({}));
    const cancel2 = vi.fn(async () => ({}));
    const request1 = openThreadSearchRequest(34, listener1, () => first.promise, cancel1);
    const request2 = openThreadSearchRequest(35, listener2, () => second.promise, cancel2);
    dispatchThreadSearchPartial({ requestId: 35, data: [] });
    expect(listener1).not.toHaveBeenCalled();
    expect(listener2).toHaveBeenCalledOnce();

    await request2.cancel();
    await request2.cancel();
    expect(cancel2).toHaveBeenCalledOnce();
    dispatchThreadSearchPartial({ requestId: 35, data: [] });
    expect(listener2).toHaveBeenCalledOnce();

    const result = { data: [], nextCursor: null, backwardsCursor: null };
    first.resolve(result);
    second.resolve(result);
    await Promise.all([request1.result, request2.result]);
    await request1.cancel();
    dispatchThreadSearchPartial({ requestId: 34, data: [] });
    expect(cancel1).not.toHaveBeenCalled();
    expect(listener1).not.toHaveBeenCalled();
  });
});

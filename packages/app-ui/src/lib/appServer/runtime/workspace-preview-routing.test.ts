import { afterEach, expect, it, vi } from 'vitest';
import { BaseBridgeImpl, transportManager } from './dispatcher';
import { pendingReplies } from './pending';

afterEach(() => {
  vi.restoreAllMocks();
});

it.each(['i-platform/fsList', 'i-platform/previewOpen'])(
  '%s 只走原生平台端口，不转发给 Agent 后端',
  async (method) => {
    const bridge = new (class extends BaseBridgeImpl {
      protected sendPayload = vi.fn();
      protected sendPayloadWithReply = vi.fn(async () => {
        throw new Error('不应向 Agent 后端发送文件预览请求');
      });
    })();
    const result = { fixture: 'preview' };
    const send = vi.spyOn(transportManager, 'sendPlatformRpc').mockImplementation((payload) => {
      const request = JSON.parse(payload);
      expect(request.method).toBe(method);
      const key = String(request.id);
      const reply = pendingReplies.get(key);
      expect(reply?.channel).toBe('port');
      pendingReplies.delete(key);
      reply?.resolve(result);
    });

    await expect(bridge.callV2(method)).resolves.toEqual(result);
    expect(send).toHaveBeenCalledOnce();
  },
);

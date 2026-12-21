import { describe, expect, it } from 'vitest';
import { createCodexApi, type CodexRpcClient } from '../index';

describe('Codex API', () => {
  it('按领域方法生成明确的 app-server RPC 调用', async () => {
    const calls: Array<{ method: string; params?: Record<string, unknown> }> = [];
    const client: CodexRpcClient = {
      async rpc(method, params) {
        calls.push({ method, params });
        return {} as never;
      },
    };
    const api = createCodexApi(client);

    await api.accountRead(true);
    await api.configRead({ includeLayers: false });
    await api.threadArchive('thread-1');

    expect(calls).toEqual([
      { method: 'account/read', params: { refreshToken: true } },
      { method: 'config/read', params: { includeLayers: false } },
      { method: 'thread/archive', params: { threadId: 'thread-1' } },
    ]);
  });
});

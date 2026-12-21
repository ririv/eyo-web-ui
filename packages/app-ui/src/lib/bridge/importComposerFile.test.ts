// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createConfigApi } from '@ririv/codex-api';
import type { BridgeClient } from '../appServer';
import { importComposerFile } from './importComposerFile';
import { MOCK_CODEX_HOME, MockFiles } from './mock/files/files';
import { MockRpcRouter } from './mock/rpc';

describe('导入本机聊天附件', () => {
  it('通过宿主文件接口写入二进制内容，同名文件互不覆盖', async () => {
    const routes = new MockRpcRouter([new MockFiles(() => true).rpc]);
    const api = createConfigApi({
      async rpc<T>(method: string, params?: Record<string, unknown>) {
        const handler = routes.find(method);
        if (!handler) throw new Error(method);
        return (await handler(params, method)) as T;
      },
    });
    const bridge = { ...api, getCodexHome: () => MOCK_CODEX_HOME } as BridgeClient;
    const name = '项目 1.pdf';
    const first = await importComposerFile(bridge, new File([new Uint8Array([0, 255])], name));
    const second = await importComposerFile(bridge, new File([], name));
    expect(first).toMatchObject({ type: 'file', name });
    expect(first.path).not.toBe(second.path);
    expect(await api.fsReadFile({ path: first.path })).toEqual({ dataBase64: 'AP8=' });
    expect(await api.fsReadFile({ path: second.path })).toEqual({ dataBase64: '' });
  });

  it('Windows 按宿主路径分隔符创建并写入附件，写入失败不给出路径', async () => {
    const bridge = {
      getCodexHome: () => 'C:\\Users\\demo\\.codex\\',
      fsCreateDirectory: vi.fn(),
      fsWriteFile: vi.fn().mockRejectedValue(new Error('存储空间不足')),
    } as unknown as BridgeClient;
    await expect(importComposerFile(bridge, new File(['a'], 'a.txt'))).rejects.toThrow(
      '存储空间不足',
    );
    const [{ path }] = vi.mocked(bridge.fsCreateDirectory).mock.calls[0];
    expect(path).toMatch(/^C:\\Users\\demo\\\.codex\\composer-files\\[a-f0-9-]{36}$/);
    expect(bridge.fsWriteFile).toHaveBeenCalledWith({ path: path + '\\a.txt', dataBase64: 'YQ==' });
  });

  it('路径片段、设备名及超限文件在读取前拒绝', async () => {
    const bridge = { getCodexHome: vi.fn() } as unknown as BridgeClient;
    for (const name of ['..', '../a', '..\\a', 'a\nb', 'CON.txt', 'a:stream', 'a.']) {
      await expect(importComposerFile(bridge, new File([], name))).rejects.toThrow('文件名无效');
    }
    const oversized = new File([new ArrayBuffer(10_000_001)], 'data.zip');
    await expect(importComposerFile(bridge, oversized)).rejects.toThrow(RangeError);
    expect(bridge.getCodexHome).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { BridgeClient } from '$lib/appServer';
import { pickComposerAttachments } from './composerAttachments';

afterEach(() => vi.unstubAllGlobals());

it('移动宿主明确拒绝附件 RPC 时，不走网页选择器', async () => {
  vi.stubGlobal('codexBridge', { platform: 'ios' });
  const rpc = vi.fn().mockRejectedValue(new Error('Method not found'));
  const input = document.createElement('input');
  const click = vi.spyOn(input, 'click');
  await expect(pickComposerAttachments({ rpc } as unknown as BridgeClient, 'photos', input, vi.fn()))
    .rejects.toThrow('Method not found');
  expect(rpc).toHaveBeenCalledExactlyOnceWith('i-platform/pickComposerAttachments', { source: 'photos' });
  expect(click).not.toHaveBeenCalled();
});

it('移动宿主返回相机受限，不误当成取消或设备没有相机', async () => {
  vi.stubGlobal('codexBridge', { platform: 'ios' });
  const rpc = vi.fn().mockResolvedValue({ type: 'cameraRestricted' });
  await expect(pickComposerAttachments(
    { rpc } as unknown as BridgeClient, 'capture', document.createElement('input'), vi.fn(),
  )).rejects.toMatchObject({ reason: 'cameraRestricted' });
});

it('系统取消拍照只交回空列表', async () => {
  vi.stubGlobal('codexBridge', { platform: 'ios' });
  const rpc = vi.fn().mockResolvedValue({ type: 'cancelled' });
  await expect(pickComposerAttachments(
    { rpc } as unknown as BridgeClient, 'capture', document.createElement('input'), vi.fn(),
  )).resolves.toEqual([]);
});

it('桌面连接 Android 执行环境时，仍使用桌面网页选择器', async () => {
  vi.stubGlobal('codexBridge', { platform: 'desktop' });
  const rpc = vi.fn();
  const bridge = { rpc, getPlatformOs: () => 'android' } as unknown as BridgeClient;
  const input = document.createElement('input');
  const click = vi.spyOn(input, 'click');
  const pending = pickComposerAttachments(bridge, 'photos', input, vi.fn());

  expect(click).toHaveBeenCalledOnce();
  expect(rpc).not.toHaveBeenCalled();
  input.dispatchEvent(new Event('cancel'));
  await expect(pending).resolves.toEqual([]);
  expect(input.onchange).toBeNull();
  expect(input.oncancel).toBeNull();
});

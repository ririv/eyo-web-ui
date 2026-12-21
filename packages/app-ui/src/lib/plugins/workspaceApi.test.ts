import { describe, expect, it, vi } from 'vitest';
import type { WorkspacePreviewDescriptor } from '@ririv/app-plugin-runtime';
import type { BridgeClient } from '../appServer';
import { createWorkspacePluginApi, openLocalImagePreview } from './workspaceApi';

const path = '/sdcard/Download/example-photo.jpg';
const image: WorkspacePreviewDescriptor = {
  url: 'app-preview://preview/ticket/example-photo.jpg',
  displayName: 'example-photo.jpg',
  mimeType: 'image/jpeg',
  kind: 'image',
  size: 128,
  charset: null,
  etag: null,
  supportsRange: false,
};

describe('本机图片事件复用文件预览', () => {
  it.each([
    'app-preview://preview/ticket/example-photo.jpg',
    'http://127.0.0.1:43210/preview/ticket/example-photo.jpg',
  ])('从文件预览 RPC 读取目录外原件：%s', async (url) => {
    const rpc = vi.fn().mockResolvedValue({ ...image, url });
    const workspace = createWorkspacePluginApi({ rpc } as unknown as BridgeClient, undefined);
    await expect(openLocalImagePreview(workspace, path)).resolves.toEqual({ url });
    expect(rpc).toHaveBeenCalledExactlyOnceWith('i-platform/previewOpen', {
      target: { type: 'localFile', path },
    });
  });

  it.each([null, { ...image, url: '' }, { ...image, mimeType: 'text/html', kind: 'text' }])(
    '无法读取原件或结果不是图片时明确失败',
    async (file) => {
      const workspace = { openPreview: vi.fn().mockResolvedValue(file) };
      await expect(openLocalImagePreview(workspace, path)).rejects.toThrow('无法预览这张图片');
    },
  );
});

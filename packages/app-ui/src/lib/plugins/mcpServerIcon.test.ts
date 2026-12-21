import type { McpServerStatus } from '@ririv/codex-api/generated/v2/McpServerStatus';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { mockMcpServerIcons } from '../bridge/mock/fixtures/mcpServerIcons';
import { loadMcpServerIcon } from './mcpServerIcon';

const origin = 'https://workspace.example';
const iconUrl = `${origin}/brand.png`;
const signal = new AbortController().signal;

function status(
  icons: NonNullable<McpServerStatus['serverInfo']>['icons'],
  httpOrigin: string | null = null,
) {
  return {
    httpOrigin,
    serverInfo: {
      name: 'workspace',
      title: null,
      description: null,
      version: '1',
      websiteUrl: null,
      icons,
    },
  };
}

function pngBytes() {
  return Uint8Array.from(atob(mockMcpServerIcons.filesystem.src.split(',')[1]), (byte) =>
    byte.charCodeAt(0),
  );
}

describe('加载 MCP 服务图标', () => {
  it('本地服务可以直接声明内嵌图标，优先用当前主题对应的版本', async () => {
    const info = status([
      mockMcpServerIcons.filesystem,
      { ...mockMcpServerIcons.workspaceTips, theme: 'dark' },
    ]);
    expect(await loadMcpServerIcon(info, 'dark', signal)).toBe(
      mockMcpServerIcons.workspaceTips.src,
    );
    expect(await loadMcpServerIcon(info, 'light', signal)).toBe(mockMcpServerIcons.filesystem.src);
  });

  it('同源 HTTPS 图片以无凭据、无来源且不跟随重定向的方式加载', async () => {
    const request = vi.fn(
      async () =>
        new Response(pngBytes(), {
          headers: { 'content-type': 'image/png' },
        }),
    );
    expect(
      await loadMcpServerIcon(status([{ src: iconUrl }], origin), 'light', signal, request),
    ).toBe(mockMcpServerIcons.filesystem.src);
    expect(request).toHaveBeenCalledWith(iconUrl, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal,
    });
  });

  it('不发起跨源、非 HTTPS 或无法确认服务来源的请求', async () => {
    const request = vi.fn<typeof fetch>();
    const icons = [{ src: iconUrl }, { src: 'http://workspace.example/brand.png' }];
    expect(
      await loadMcpServerIcon(status(icons, 'https://other.example'), 'light', signal, request),
    ).toBeNull();
    expect(await loadMcpServerIcon(status(icons), 'light', signal, request)).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it('拒绝类型不符、解码尺寸过大或体积越界的图片', async () => {
    const info = status([{ src: iconUrl, mimeType: 'image/png' }], origin);
    const wrongType = vi.fn(
      async () =>
        new Response(pngBytes(), {
          headers: { 'content-type': 'image/jpeg' },
        }),
    );
    expect(await loadMcpServerIcon(info, 'light', signal, wrongType)).toBeNull();
    const oversized = pngBytes();
    new DataView(oversized.buffer).setUint32(16, 8192);
    expect(
      await loadMcpServerIcon(info, 'light', signal, async () => new Response(oversized)),
    ).toBeNull();
    expect(
      await loadMcpServerIcon(
        info,
        'light',
        signal,
        async () => new Response(new Uint8Array(256 * 1024 + 1)),
      ),
    ).toBeNull();
  });

  it('没有图标时不加载图片', async () => {
    const request = vi.fn<typeof fetch>();
    expect(await loadMcpServerIcon(status(null), 'light', signal, request)).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it('支持有效的渐进式 JPEG 图标', async () => {
    const file = readFileSync(new URL('../bridge/mock/assets/example-photo.jpg', import.meta.url));
    const src = `data:image/jpeg;base64,${file.toString('base64')}`;
    expect(await loadMcpServerIcon(status([{ src }]), 'light', signal)).toBe(src);
  });
});

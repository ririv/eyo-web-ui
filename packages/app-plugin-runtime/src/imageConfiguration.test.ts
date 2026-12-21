import { describe, expect, it } from 'vitest';
import { parseAppPluginImageSource } from './imageConfiguration';

describe('图片配置持久化边界', () => {
  it('保留未设置、本地图片和网址三种互斥来源', () => {
    expect(parseAppPluginImageSource({ type: 'none' })).toEqual({ type: 'none' });
    expect(
      parseAppPluginImageSource({ type: 'local', assetId: 'image-1', name: '照片.png' }),
    ).toEqual({ type: 'local', assetId: 'image-1', name: '照片.png' });
    expect(parseAppPluginImageSource({ type: 'url', url: 'https://example.com' })).toEqual({
      type: 'url',
      url: 'https://example.com/',
    });
  });

  it.each([
    null,
    false,
    {},
    { type: 'local', assetId: '', name: 'a.png' },
    { type: 'url', url: 'blob:temporary' },
    { type: 'url', url: 'javascript:alert(1)' },
    { type: 'url', url: 'data:image/png;base64,abc' },
    { type: 'url', url: 'https://user:password@example.com/a.png' },
  ])('拒绝存储中损坏或不受支持的来源：%j', (value) => {
    expect(() => parseAppPluginImageSource(value)).toThrow();
  });
});

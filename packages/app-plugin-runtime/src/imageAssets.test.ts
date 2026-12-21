import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { deleteAppPluginImage, loadAppPluginImage, saveAppPluginImage } from './imageAssets';

describe('本地插件图片资源库', () => {
  beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));
  afterEach(() => vi.unstubAllGlobals());

  it('保存二进制后可跨连接读取，不依赖临时 URL', async () => {
    const image = new Blob(['local-image'], { type: 'image/png' });
    const id = await saveAppPluginImage(image);
    const restored = await loadAppPluginImage(id);
    expect(restored.type).toBe('image/png');
    expect(await restored.text()).toBe('local-image');
  });
  it('替换资源时新旧引用互不影响，删除只清理指定图片', async () => {
    const oldId = await saveAppPluginImage(new Blob(['old'], { type: 'image/png' }));
    const nextId = await saveAppPluginImage(new Blob(['new'], { type: 'image/jpeg' }));
    await deleteAppPluginImage(oldId);
    await expect(loadAppPluginImage(oldId)).rejects.toThrow('不存在');
    expect(await (await loadAppPluginImage(nextId)).text()).toBe('new');
  });
  it('不接收非图片二进制', async () => {
    await expect(saveAppPluginImage(new Blob(['text'], { type: 'text/plain' }))).rejects.toThrow();
  });
  it('浏览器拒绝打开数据库时把错误交给调用方', async () => {
    vi.stubGlobal('indexedDB', {
      open() {
        throw new Error('存储不可用');
      },
    });
    await expect(saveAppPluginImage(new Blob(['image'], { type: 'image/png' }))).rejects.toThrow(
      '存储不可用',
    );
  });
});

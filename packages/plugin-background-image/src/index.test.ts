// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppPluginRuntime, UiSlot } from '@ririv/app-plugin-runtime';
import { createThemeRuntime } from '@ririv/theme-runtime';
import { backgroundImagePlugin } from './index';
import { loadBackgroundImage } from './loadImage';

vi.mock('@ririv/app-plugin-runtime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ririv/app-plugin-runtime')>()),
  loadAppPluginImage: vi.fn(async () => new Blob(['image'], { type: 'image/png' })),
}));

function createRuntime() {
  return new AppPluginRuntime(createThemeRuntime());
}

const originalDecode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');

describe('背景图片插件', () => {
  let runtime: AppPluginRuntime;
  beforeEach(async () => {
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = vi.fn(() => 'blob:local-image');
        static revokeObjectURL = vi.fn();
      },
    );
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      configurable: true,
      value: vi.fn().mockResolvedValue(undefined),
    });
    runtime = createRuntime();
    await runtime.ready();
  });
  afterEach(async () => {
    await runtime.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    if (originalDecode) Object.defineProperty(HTMLImageElement.prototype, 'decode', originalDecode);
    else Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
  });
  it('未设置图片时不绘制背景，也不覆盖主题', async () => {
    await runtime.install(backgroundImagePlugin, {
      chatMaskOpacity: 0,
      image: { type: 'none' },
    });
    expect(runtime.uiSlots.list(UiSlot.ShellBackground)).toHaveLength(0);
    expect(runtime.uiSlots.list(UiSlot.MainContentBackground)).toHaveLength(0);
    expect(runtime.getState(backgroundImagePlugin.id).type).toBe('active');
  });
  it('网址图片只挂载背景插槽，卸载清除贡献与 DOM', async () => {
    await runtime.install(backgroundImagePlugin, {
      chatMaskOpacity: 0,
      image: { type: 'url', url: 'https://example.com/a.png' },
    });
    const entries = runtime.uiSlots.list(UiSlot.ShellBackground);
    expect(entries).toHaveLength(1);
    const host = document.createElement('div');
    const dispose = await entries[0].renderer.mount(
      host,
      {},
      { signal: new AbortController().signal },
    );
    expect(host.querySelector('img')?.src).toBe('https://example.com/a.png');
    expect(host.querySelector('img')?.style.objectFit).toBe('cover');
    await dispose?.();
    expect(host.children).toHaveLength(0);
    await runtime.uninstall(backgroundImagePlugin.id);
    expect(runtime.uiSlots.list(UiSlot.ShellBackground)).toHaveLength(0);
  });
  it('遮罩作为主内容背景层挂载，卸载时随插件清除', async () => {
    await runtime.install(backgroundImagePlugin, {
      chatMaskOpacity: 35,
      image: { type: 'url', url: 'https://example.com/a.png' },
    });
    const entries = runtime.uiSlots.list(UiSlot.MainContentBackground);
    expect(entries).toHaveLength(1);
    const host = document.createElement('div');
    const dispose = await entries[0].renderer.mount(
      host,
      {},
      { signal: new AbortController().signal },
    );
    expect((host.firstElementChild as HTMLElement).style.background).toBe(
      'color-mix(in srgb, var(--color-main-content-background) 35%, transparent)',
    );
    await dispose?.();
    expect(host.children).toHaveLength(0);
    await runtime.uninstall(backgroundImagePlugin.id);
    expect(runtime.uiSlots.list(UiSlot.MainContentBackground)).toHaveLength(0);
  });
  it('本地图片卸载时释放临时地址，但不删除持久图片', async () => {
    await runtime.install(backgroundImagePlugin, {
      chatMaskOpacity: 0,
      image: { type: 'local', assetId: 'saved-image', name: 'a.png' },
    });
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
    await runtime.uninstall(backgroundImagePlugin.id);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local-image');
  });
  it('解码失败只标记该插件失败，并释放本地地址', async () => {
    vi.mocked(HTMLImageElement.prototype.decode).mockRejectedValue(new Error('损坏图片'));
    await expect(
      runtime.install(backgroundImagePlugin, {
        chatMaskOpacity: 0,
        image: { type: 'local', assetId: 'bad', name: 'bad.png' },
      }),
    ).rejects.toThrow();
    expect(runtime.getState(backgroundImagePlugin.id).type).toBe('failed');
    expect(runtime.uiSlots.list(UiSlot.ShellBackground)).toHaveLength(0);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local-image');
  });
  it('网络图片一直不响应时有明确超时', async () => {
    vi.useFakeTimers();
    vi.mocked(HTMLImageElement.prototype.decode).mockReturnValue(new Promise(() => {}));
    const result = expect(loadBackgroundImage('https://example.com/slow.png')).rejects.toThrow(
      '加载超时',
    );
    await vi.advanceTimersByTimeAsync(15_000);
    await result;
  });
});

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { saveAppPluginImage, deleteAppPluginImage } from '@ririv/app-plugin-runtime';
import AppPluginImageField from './AppPluginImageField.svelte';
import type { AppPluginImageSource } from '@ririv/app-plugin-runtime';

vi.mock('@ririv/app-plugin-runtime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ririv/app-plugin-runtime')>()),
  saveAppPluginImage: vi.fn(async () => 'saved-image'),
  deleteAppPluginImage: vi.fn(async () => {}),
  loadAppPluginImage: vi.fn(async () => new Blob(['preview'], { type: 'image/png' })),
}));
vi.mock('$lib/paraglide/messages.js', () => ({
  plugin_image_replace: () => '更换图片',
  plugin_image_pick_title: () => '选择一张喜欢的图片',
  plugin_image_pick_hint: () => '点击选择',
  plugin_image_preview_failed: () => '预览失败',
  plugin_image_preview_loading: () => '正在读取',
  plugin_image_url: () => '图片网址',
  plugin_image_apply_url: () => '使用网址',
  plugin_image_choose_file: () => '选择本地图片',
  plugin_image_clear: () => '清除图片',
  plugin_image_none: () => '尚未设置图片',
  plugin_image_local: ({ name }: { name: string }) => name,
  plugin_image_saving: () => '正在保存',
  plugin_image_invalid_url: () => '网址无效',
  plugin_image_save_failed: () => '保存失败',
  plugin_image_file_failed: () => '图片保存失败',
}));

let host: HTMLElement;
let component: ReturnType<typeof mount>;
const onConfigure = vi.fn(async () => true);
const originalDecode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');

function render(value: AppPluginImageSource = { type: 'none' }, showLabel = true) {
  component = mount(AppPluginImageField, {
    target: host,
    props: {
      field: { type: 'image', key: 'image', label: '背景', description: '说明', value },
      pluginId: 'test',
      onConfigure,
      showLabel,
    },
  });
  flushSync();
}
function selectFile() {
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', {
    value: [new File(['image'], 'photo.png', { type: 'image/png' })],
  });
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  onConfigure.mockResolvedValue(true);
  Object.defineProperty(HTMLImageElement.prototype, 'decode', {
    configurable: true,
    value: vi.fn().mockResolvedValue(undefined),
  });
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:preview');
      static revokeObjectURL = vi.fn();
    },
  );
});
afterEach(async () => {
  await unmount(component);
  host.remove();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  if (originalDecode) Object.defineProperty(HTMLImageElement.prototype, 'decode', originalDecode);
  else Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
});

describe('插件图片配置交互', () => {
  it('本地选择只保留预览区一个入口，网址入口单独提供', () => {
    render();
    const localEntries = host.querySelectorAll('button[aria-label="选择本地图片"]');
    expect(localEntries).toHaveLength(1);
    expect(localEntries[0].classList.contains('aspect-video')).toBe(true);
    expect(
      [...host.querySelectorAll('button')].some(
        (button) => button.textContent?.trim() === '图片网址',
      ),
    ).toBe(true);
    expect(host.textContent).toContain('尚未设置图片');
  });
  it('单图片配置以预览为主，不重复展示标题或无效清除操作', () => {
    render({ type: 'none' }, false);
    expect(host.textContent).not.toContain('背景');
    expect(host.textContent).toContain('选择一张喜欢的图片');
    expect(host.querySelector('form')).toBeNull();
    expect(host.querySelector('button[title="清除图片"]')).toBeNull();
  });
  it('本地图片显示独立预览，不触发配置保存', async () => {
    render({ type: 'local', assetId: 'existing', name: 'old.png' });
    await vi.waitFor(() =>
      expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:preview'),
    );
    expect(onConfigure).not.toHaveBeenCalled();
  });
  it('输入网址不立即重装插件，提交后才保存', async () => {
    render();
    expect(host.querySelector('form')).toBeNull();
    [...host.querySelectorAll('button')]
      .find((button) => button.textContent?.trim() === '图片网址')!
      .click();
    flushSync();
    const input = host.querySelector<HTMLInputElement>('input[type="text"]')!;
    input.value = 'https://example.com/image.png';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(onConfigure).not.toHaveBeenCalled();
    host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() =>
      expect(onConfigure).toHaveBeenCalledWith('test', 'image', { type: 'url', url: input.value }),
    );
  });
  it('本地图片先解码和保存，再提交持久化引用', async () => {
    render();
    selectFile();
    await vi.waitFor(() =>
      expect(onConfigure).toHaveBeenCalledWith('test', 'image', {
        type: 'local',
        assetId: 'saved-image',
        name: 'photo.png',
      }),
    );
    expect(saveAppPluginImage).toHaveBeenCalledOnce();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
    expect(deleteAppPluginImage).not.toHaveBeenCalled();
  });
  it('配置保存失败时清理新图片，不留下孤立资源', async () => {
    onConfigure.mockResolvedValue(false);
    render();
    selectFile();
    await vi.waitFor(() => expect(deleteAppPluginImage).toHaveBeenCalledWith('saved-image'));
    flushSync();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });
  it('清除是显式空来源，不是空网址或临时地址', async () => {
    render({ type: 'local', assetId: 'existing', name: 'old.png' });
    const clear = host.querySelector<HTMLButtonElement>('button[title="清除图片"]')!;
    clear.click();
    await vi.waitFor(() =>
      expect(onConfigure).toHaveBeenCalledWith('test', 'image', { type: 'none' }),
    );
  });
});

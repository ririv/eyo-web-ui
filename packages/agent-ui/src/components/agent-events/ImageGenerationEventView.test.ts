// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import ImageGenerationEventView from './ImageGenerationEventView.svelte';
import ImageViewer from '@ririv/plugin-image-preview/viewer';
import { setImagePreviewLocale } from '@ririv/plugin-image-preview/locale';
import { agentUiHostContext } from '../../host.js';
import type { ImageGenerationItem } from '../../model/index.js';
import { getLocale, setLocale } from '../../paraglide/runtime.js';

let host: HTMLElement;
let component: ReturnType<typeof mount> | null;
let originalLocale: ReturnType<typeof getLocale>;
const localFileUrl = vi.fn();

beforeEach(() => {
  originalLocale = getLocale();
  void setLocale('zh', { reload: false });
  setImagePreviewLocale('zh');
  localFileUrl.mockReset().mockResolvedValue({ url: '/test-image.jpg' });
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  host.remove();
  void setLocale(originalLocale, { reload: false });
});

function render(overrides: Partial<ImageGenerationItem> = {}, expanded = false) {
  const onToggle = vi.fn();
  component = mount(ImageGenerationEventView, {
    target: host,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl, imagePreview: () => ImageViewer }),
    props: {
      item: {
        id: 'image',
        status: 'completed',
        revisedPrompt: '绘制流程图',
        output: { type: 'inline', result: 'aW1hZ2UtYnl0ZXM=' },
        savedPath: '/mock/image.jpg',
        ...overrides,
      },
      expanded,
      onToggle,
    },
  });
  flushSync();
  return onToggle;
}

describe('图片生成事件', () => {
  it('图片位于共享事件详情中，点击图片打开大图', async () => {
    const onToggle = render({}, true);
    await tick();
    const header = host.querySelector<HTMLButtonElement>('button.chat-agent-event-row')!;
    expect(header.textContent).toContain('生成图像');
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('.selectable-content img')).not.toBeNull();
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/test-image.jpg');
    expect(host.querySelector('img')?.classList.contains('max-h-[420px]')).toBe(true);
    header.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
    host.querySelector<HTMLButtonElement>('button[aria-label="打开生成图像详情"]')!.click();
    flushSync();
    expect(
      document.body.querySelector('[role="dialog"] [aria-label="关闭图像查看器"]'),
    ).not.toBeNull();
  });

  it('收起的事件不显示预览图', async () => {
    render();
    await tick();
    expect(host.querySelector('button.chat-agent-event-row')?.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('img')).toBeNull();
  });

  it('提示词在图片上方以无标签、无卡片的普通段落显示', async () => {
    render({ revisedPrompt: '绘制流程图\n采用简洁布局' }, true);
    await tick();
    const paragraph = host.querySelector('.selectable-content p')!;
    expect(paragraph.textContent?.trim()).toBe('绘制流程图\n采用简洁布局');
    expect(paragraph.nextElementSibling?.querySelector('img')).not.toBeNull();
    expect(host.querySelector('.tool-detail-card, pre')).toBeNull();
    expect(host.textContent).not.toContain('修订提示词');
    expect(host.textContent).not.toContain('aW1hZ2UtYnl0ZXM=');
  });

  it('无详情的运行态没有空展开入口', () => {
    render({ status: 'inProgress', revisedPrompt: null, savedPath: null });
    expect(host.querySelector('[aria-expanded]')).toBeNull();
    expect(localFileUrl).not.toHaveBeenCalled();
  });

  it('只有图片时也可以开合详情，大图说明不显示 Base64', async () => {
    render({ revisedPrompt: null }, true);
    await tick();
    expect(host.querySelector('button.chat-agent-event-row')?.getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('pre')).toBeNull();
    host.querySelector<HTMLButtonElement>('button[aria-label="打开生成图像详情"]')!.click();
    flushSync();
    expect(
      document.body.querySelector('[role="dialog"] [aria-label="关闭图像查看器"]'),
    ).not.toBeNull();
    expect(host.textContent).not.toContain('aW1hZ2UtYnl0ZXM=');
  });

  it('生成失败保留共享失败徽标，不再显示运行流光', () => {
    render({ status: 'failed', savedPath: null }, true);
    expect(host.querySelector('[role="button"][aria-label="图像生成失败"]')).not.toBeNull();
    expect(host.querySelector('.shimmer-surface')).toBeNull();
    expect(host.querySelector('[aria-label="结果"]')).toBeNull();
  });

  it('读取预览失败有独立说明，不误报成生成失败', async () => {
    localFileUrl.mockRejectedValue(new Error('读取权限不足'));
    render({}, true);
    await tick();
    await tick();
    expect(host.querySelector('[role="button"][aria-label="图片预览加载失败"]')).not.toBeNull();
    expect(host.querySelector('[aria-label="图片预览加载失败"] pre')?.textContent).toBe(
      '读取权限不足',
    );
    expect(host.querySelector('img')).toBeNull();
  });

  it('图片资源加载失败也进入预览错误态', async () => {
    render({}, true);
    await tick();
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    flushSync();
    expect(host.querySelector('[role="button"][aria-label="图片预览加载失败"]')).not.toBeNull();
    expect(host.querySelector('img')).toBeNull();
  });
});

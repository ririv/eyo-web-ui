// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { expect, it, vi } from 'vitest';
import ImageViewer from '@ririv/plugin-image-preview/viewer';
import { agentUiHostContext } from '../../host.js';
import { MarkdownStreamPresenter, type MarkdownBlock } from '../../markdown/index.js';
import MarkdownContent from './MarkdownContent.svelte';

async function withMarkdown(content: string, previewEnabled: boolean, verify: (container: HTMLElement) => void) {
  const preference = vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(true);
  const container = document.body.appendChild(document.createElement('div'));
  let blocks: MarkdownBlock[] = [];
  const presenter = new MarkdownStreamPresenter((result) => { blocks = result.blocks; });
  presenter.update({ itemKey: 'images', content, streaming: false });
  const view = mount(MarkdownContent, {
    target: container,
    context: agentUiHostContext({
      openExternalUrl: vi.fn(), localFileUrl: vi.fn(), imagePreview: () => previewEnabled ? ImageViewer : undefined,
    }),
    props: { blocks },
  });
  try {
    flushSync();
    verify(container);
  } finally {
    await unmount(view);
    presenter.dispose();
    container.remove();
    preference.mockRestore();
  }
}

it('正文图片和全屏预览圆角相同，关闭后恢复同一个原图', async () => {
  await withMarkdown('![流程图](/diagram.png "图示")', true, (container) => {
    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="流程图"]')!;
    const original = trigger.querySelector('img')!;
    expect(original.title).toBe('图示');
    flushSync(() => trigger.click());
    const preview = document.querySelector('[role="dialog"] img')!;
    expect(preview.getAttribute('src')).toBe('/diagram.png');
    expect(preview.classList.contains('rounded-lg')).toBe(true);
    expect(original.classList.contains('rounded-lg')).toBe(true);
    expect(original.style.visibility).toBe('hidden');
    flushSync(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(trigger.querySelector('img')).toBe(original);
    expect(original.style.visibility).toBe('');
  });
});

it('链接里的图片仍属于链接，不嵌套预览按钮', async () => {
  await withMarkdown('[![缩略图](/diagram.png)](https://example.test/guide)', true, (container) => {
    expect(container.querySelector('a img[alt="缩略图"]')).not.toBeNull();
    expect(container.querySelector('button[aria-haspopup="dialog"]')).toBeNull();
  });
});

it('没有启用预览能力时，正文只显示原图', async () => {
  await withMarkdown('![流程图](/diagram.png)', false, (container) => {
    expect(container.querySelector('img[alt="流程图"]')).not.toBeNull();
    expect(container.querySelector('button')).toBeNull();
  });
});

// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import * as m from '$lib/paraglide/messages.js';
import ComposerSketchAttachment from './ComposerSketchAttachment.svelte';

it('缩略图不写标题，图片编辑与右上角移除是独立按钮', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const onOpen = vi.fn();
  const onRemove = vi.fn();
  const attachment = { id: 'sketch', url: 'data:image/png;base64,c2tldGNo' };
  const component = mount(ComposerSketchAttachment, {
    target: host,
    props: { attachment, supported: false, onOpen, onRemove },
  });
  try {
    flushSync();
    const imageButton = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${m.sketch_edit()}"]`,
    )!;
    const removeButton = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${m.sketch_remove()}"]`,
    )!;
    expect(imageButton.textContent?.trim()).toBe('');
    expect(imageButton.querySelector('img')?.getAttribute('src')).toBe(attachment.url);
    expect(removeButton.parentElement).toBe(imageButton.parentElement);
    expect(host.querySelector('[role="status"]')?.textContent).toBe(m.sketch_model_unsupported());

    imageButton.click();
    expect(onOpen).toHaveBeenCalledOnce();
    expect(onRemove).not.toHaveBeenCalled();
    removeButton.click();
    expect(onRemove).toHaveBeenCalledOnce();
    expect(onOpen).toHaveBeenCalledOnce();
  } finally {
    await unmount(component);
    host.remove();
  }
});

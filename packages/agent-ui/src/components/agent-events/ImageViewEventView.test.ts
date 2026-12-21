// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { agentUiHostContext } from '../../host.js';
import * as m from '../../paraglide/messages.js';
import ImageViewEventView from './ImageViewEventView.svelte';
import ImageViewer from '@ririv/plugin-image-preview/viewer';

let view: ReturnType<typeof mount> | undefined;
const imagePath = '/sdcard/Folders/Downloads/example-photo.jpg';

afterEach(async () => {
  if (view) await unmount(view);
  view = undefined;
  document.body.replaceChildren();
});

function render(localFileUrl: () => Promise<{ url: string }>, path = imagePath) {
  view = mount(ImageViewEventView, {
    target: document.body,
    props: { item: { id: 'image-view', path }, expanded: true, onToggle: vi.fn() },
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl, imagePreview: () => ImageViewer }),
  });
  flushSync();
}

it('通过宿主读图，显示缩略图并可打开大图', async () => {
  const localFileUrl = vi.fn(async () => ({ url: '/fixture.jpg' }));
  render(localFileUrl);
  expect(localFileUrl).toHaveBeenCalledExactlyOnceWith(imagePath);
  await vi.waitFor(() => {
    expect(document.querySelector('img')?.getAttribute('src')).toBe('/fixture.jpg');
  });
  const thumbnail = document.querySelector<HTMLButtonElement>(`button[aria-label="${m.msg_image_view()}"]`)!;
  flushSync(() => thumbnail.click());
  expect(document.querySelector('[role="dialog"] img')?.getAttribute('src')).toBe('/fixture.jpg');
});

it('读取失败时提示，不用路径当作浏览器图片地址', async () => {
  render(async () => { throw new Error('图片不存在'); });
  await vi.waitFor(() => {
    expect(document.querySelector('[role="status"]')?.textContent).toBe(m.msg_image_preview_load_failed());
  });
  expect(document.querySelector('img')).toBeNull();
});

it.each([imagePath, String.raw`C:\Users\demo\example-photo.jpg`])(
  '事件标题和提示只显示文件名，但打开图片仍使用原路径：%s',
  (path) => {
    const localFileUrl = vi.fn(async () => ({ url: '/fixture.jpg' }));
    render(localFileUrl, path);
    const row = document.querySelector('.chat-agent-event-row')!;
    expect(row.querySelector('[title="example-photo.jpg"]')?.textContent).toContain('example-photo.jpg');
    expect(row.textContent).not.toContain(path);
    expect(localFileUrl).toHaveBeenCalledExactlyOnceWith(path);
  },
);

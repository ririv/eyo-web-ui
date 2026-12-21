// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import FilePreview from './components/FilePreview.svelte';

it('SVG 预览使用图片元素，不将源文件插入应用 DOM', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const file = {
    kind: 'svg', mimeType: 'image/svg+xml', url: 'blob:preview', displayName: 'drawing.svg',
  };
  const component = mount(FilePreview, {
    target: host,
    props: { request: { file, fileName: file.displayName, intent: 'preview', text: '<svg id="document-content" />' } },
  });
  try {
    flushSync();
    expect(host.querySelector('img')?.getAttribute('src')).toBe(file.url);
    expect(host.querySelector('img')?.alt).toBe(file.displayName);
    expect(host.querySelector('#document-content')).toBeNull();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('未启用图片插件时不绕过服务直接显示普通图片', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const file = {
    kind: 'image', mimeType: 'image/png', url: 'blob:preview', displayName: 'drawing.png',
  };
  const component = mount(FilePreview, {
    target: host,
    props: { request: { file, fileName: file.displayName, intent: 'preview', text: null } },
  });
  try {
    flushSync();
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toMatch(/插件未启用|plugin is disabled/);
  } finally {
    await unmount(component);
    host.remove();
  }
});

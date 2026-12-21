// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import { agentUiHostContext } from '../../host.js';
import { ChatRenderItemType, type ChatRenderItem } from '../../model/index.js';
import * as m from '../../paraglide/messages.js';
import ChatRenderItemView from './ChatRenderItemView.svelte';

it('并行搜索与图片生成各自停止流光，搜索结果原地更新，另一个工具的流光不重建', async () => {
  const search = fromStore(writable<Extract<ChatRenderItem, { type: typeof ChatRenderItemType.WebSearch }>>({
    type: ChatRenderItemType.WebSearch, activity: 'running',
    data: { id: 'search', actionType: 'search', detail: 'Svelte', results: [] },
  }));
  const image = fromStore(writable<ChatRenderItem>({
    type: ChatRenderItemType.ImageGeneration, activity: 'running',
    data: {
      id: 'image', status: 'in_progress', revisedPrompt: null, savedPath: null,
      output: { type: 'inline', result: '' },
    },
  }));
  const container = document.body.appendChild(document.createElement('div'));
  const searchHost = container.appendChild(document.createElement('div'));
  const imageHost = container.appendChild(document.createElement('div'));
  const context = agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() });
  const searchView = mount(ChatRenderItemView, {
    target: searchHost, context, props: { get item() { return search.current; } },
  });
  const imageView = mount(ChatRenderItemView, {
    target: imageHost, context, props: { get item() { return image.current; } },
  });

  try {
    flushSync();
    const searchHeader = searchHost.querySelector('.agent-event-header');
    const imageMask = imageHost.querySelector('.shimmer-surface');
    expect(searchHeader?.textContent).toContain(m.msg_web_search_running());
    expect(searchHeader?.querySelector('.shimmer-surface')).not.toBeNull();
    expect(imageMask).not.toBeNull();

    flushSync(() => { search.current = {
      ...search.current, activity: undefined,
      data: { ...search.current.data, results: [{ title: 'Svelte', url: 'https://svelte.dev/' }] },
    }; });
    expect(searchHost.querySelector('.agent-event-header')).toBe(searchHeader);
    expect(searchHeader?.textContent).toContain(m.msg_web_search());
    expect(searchHeader?.querySelector('.shimmer-surface')).toBeNull();
    expect(searchHeader?.querySelector('button[aria-expanded]')).not.toBeNull();
    expect(imageHost.querySelector('.shimmer-surface')).toBe(imageMask);

    // 图片状态属于内容快照，只有调用生命周期才能开启或停止事件行的流光。
    flushSync(() => { image.current = { ...image.current, activity: undefined }; });
    expect(imageHost.querySelector('.shimmer-surface')).toBeNull();
  } finally {
    await Promise.all([unmount(searchView), unmount(imageView)]);
    container.remove();
  }
});

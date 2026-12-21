// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import SearchField from '../../app-ui/src/lib/components/controls/SearchField.svelte';
import DictionarySearch from './DictionarySearch.svelte';
import type { DictionaryPort, DictionaryReply } from './contract';

it('显式提交搜索，按设置顺序传入启用词典，点结果只查询命中的来源', async () => {
  const second = { id: 'second', title: '术语', volumes: 0 };
  const first = { id: 'first', title: '示例', volumes: 0 };
  const request = vi.fn<DictionaryPort['request']>(async (command) => {
    switch (command.type) {
      case 'search': return { type: 'searchResults', hits: [
        { dictionaryId: first.id, dictionaryTitle: first.title, headword: 'Token' },
        { dictionaryId: second.id, dictionaryTitle: second.title, headword: 'Token' },
      ] };
      case 'list': return { type: 'catalog', directory: '/mock/Dictionaries', dictionaries: [first, second] };
      case 'lookup': return { type: 'found', headword: '词元', markup: '<p>词法单元</p>' };
      default: throw new Error('意外的词典请求');
    }
  });
  const port = { request, chooseLibrary: async () => ({ type: 'cancelled' } as const) };
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(DictionarySearch, {
    target: host, props: { port, readLanguage: () => 'zh', sourceIds: [first.id, second.id], SearchField },
  });
  try {
    const form = host.querySelector('form')!;
    const input = host.querySelector('input')!;
    flushSync(() => {
      input.value = 'tok';
      input.dispatchEvent(new Event('input'));
    });
    expect(request).not.toHaveBeenCalled();
    flushSync(() => form.dispatchEvent(new SubmitEvent('submit', { cancelable: true })));
    await vi.waitFor(() => expect(host.querySelectorAll('li')).toHaveLength(2));
    expect(request).toHaveBeenCalledExactlyOnceWith({ type: 'search', ids: [first.id, second.id], query: 'tok' });
    flushSync(() => host.querySelectorAll('li > button')[1].dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await vi.waitFor(() => expect(host.textContent).toContain('词法单元'));
    expect(host.querySelector('h2')?.textContent?.trim()).toBe('词元');
    expect(request).toHaveBeenLastCalledWith({ type: 'lookup', id: second.id, term: 'Token' });
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('词头输入在搜索期间改变时，不展示原查询的迟到结果', async () => {
  const { promise, resolve } = Promise.withResolvers<DictionaryReply>();
  const request = vi.fn<DictionaryPort['request']>(() => promise);
  const port = { request, chooseLibrary: async () => ({ type: 'cancelled' } as const) };
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(DictionarySearch, {
    target: host, props: { port, readLanguage: () => 'zh', sourceIds: ['first'], SearchField },
  });
  try {
    const input = host.querySelector('input')!;
    const change = (value: string) => flushSync(() => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    });
    change('tok');
    flushSync(() => host.querySelector('form')!.dispatchEvent(new SubmitEvent('submit', { cancelable: true })));
    expect(host.textContent).toContain('正在搜索词典');
    change('Fibonacci');
    resolve({ type: 'searchResults', hits: [{ dictionaryId: 'first', dictionaryTitle: '示例', headword: 'Token' }] });
    await vi.waitFor(() => expect(host.querySelector('button')?.disabled).toBe(false));
    expect(host.textContent).not.toContain('Token');
  } finally {
    await unmount(component);
    host.remove();
  }
});

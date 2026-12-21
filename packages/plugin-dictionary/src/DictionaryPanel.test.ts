// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import DictionaryPanel from './DictionaryPanel.svelte';
import type { DictionaryPort, DictionaryReply } from './contract';

it('阅读界面没有配置；切换词条时保留旧释义，直到下一条就绪', async () => {
  let resolveToken!: (reply: DictionaryReply) => void;
  const tokenReply = new Promise<DictionaryReply>((resolve) => { resolveToken = resolve; });
  const port: DictionaryPort = {
    request: vi.fn(async (command) => {
      if (command.type === 'list') return { type: 'catalog', directory: '/mock/Dictionaries', dictionaries: [
        { id: 'local', title: '示例', volumes: 0 }, { id: 'second', title: '术语', volumes: 0 },
      ] };
      if (command.type !== 'lookup') throw new Error('意外的词典请求');
      return command.term === 'Token' ? command.id === 'local' ? { type: 'notFound' } : tokenReply
        : { type: 'found', headword: 'Transformer', markup: '<p>原来的释义 <a href="entry://Token">Token</a></p>' };
    }),
    chooseLibrary: vi.fn(),
  };
  const target = document.body.appendChild(document.createElement('div'));
  const setHeading = vi.fn();
  const panel = mount(DictionaryPanel, {
    target,
    props: { port, readTerm: () => ({ term: 'Transformer', revision: 1 }), readPanelHeading: () => null,
      readLanguage: () => 'zh', readSources: () => ['local', 'second'], setHeading },
  });
  const click = (label: string) => {
    const button = [...target.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
    expect(button).toBeDefined();
    flushSync(() => button!.click());
  };
  try {
    await vi.waitFor(() => expect(target.textContent).toContain('原来的释义'));
    expect(target.querySelector('select, form, details')).toBeNull();
    expect(target.textContent).not.toContain('词典库目录');
    click('Token');
    expect(target.textContent).toContain('原来的释义');
    expect(setHeading).toHaveBeenLastCalledWith('Transformer');
    resolveToken({ type: 'found', headword: 'Token', markup: '<p>词元。</p>' });
    await vi.waitFor(() => expect(target.textContent).toContain('词元。'));
    expect(target.textContent).toContain('术语');
    expect(port.request).toHaveBeenCalledWith({ type: 'lookup', id: 'second', term: 'Token' });
    expect(setHeading).toHaveBeenLastCalledWith('Token');
    click('← 上一个词条');
    await vi.waitFor(() => expect(target.textContent).toContain('原来的释义'));
  } finally {
    await unmount(panel);
    target.remove();
  }
});

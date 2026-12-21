// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { afterEach, expect, it, vi } from 'vitest';
import { agentUiHostContext, type MarkdownTermInput } from '../../host';
import { MarkdownStreamPresenter, type MarkdownBlock } from '../../markdown';
import MarkdownContent from './MarkdownContent.svelte';

afterEach(() => vi.unstubAllGlobals());

it('生成期间可以点已确认的词条，后续请求不包含前文', async () => {
  vi.stubGlobal('IntersectionObserver', class {
    constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() { this.callback([{ isIntersecting: true }]); }
    disconnect() {}
  });
  const state = writable<MarkdownBlock[]>([]);
  const rendered = fromStore(state);
  const presentation = new MarkdownStreamPresenter(({ blocks }) => state.set(blocks));
  const push = (content: string) => {
    presentation.update({ itemKey: 'live', content, streaming: true });
    flushSync();
  };
  const match = vi.fn(async (_ids: readonly string[], inputs: readonly MarkdownTermInput[]) => inputs.map(({ text }) => {
    if (text.startsWith('Transformer')) return { settled: 13, ranges: [{ start: 0, end: 11 }] };
    return { settled: 5, ranges: [{ start: 0, end: 5 }] };
  }));
  const open = vi.fn();
  const sources = ['demo'];
  const content = document.body.appendChild(document.createElement('div'));
  const view = mount(MarkdownContent, {
    target: content,
    context: agentUiHostContext({
      openExternalUrl: vi.fn(),
      localFileUrl: vi.fn(),
      markdownTermLookup: { sources: () => sources, match, open },
    }),
    props: { get blocks() { return rendered.current; }, annotateTerms: true },
  });
  try {
    push('Transformer, To');
    await vi.waitFor(() => expect(content.querySelector('button')?.textContent?.trim()).toBe('Transformer'));
    const anchor = content.querySelector('button')!;
    anchor.click();
    expect(open).toHaveBeenCalledWith({ type: 'matched', term: 'Transformer', sources, anchor });
    expect(match.mock.calls[0][1]).toEqual([{ text: 'Transformer, To', complete: false }]);

    push('Transformer, Token.');
    await vi.waitFor(() => expect(content.querySelectorAll('button')).toHaveLength(2));
    expect(content.querySelector('button')).toBe(anchor);
    expect(match.mock.calls[1][1]).toEqual([{ text: 'Token.', complete: false }]);
    expect(content.textContent?.trim()).toBe('Transformer, Token.');
  } finally {
    await unmount(view);
    content.remove();
  }
});

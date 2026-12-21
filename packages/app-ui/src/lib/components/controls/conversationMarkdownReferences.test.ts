// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { agentUiHostContext, MarkdownContent, MarkdownStreamPresenter, type MarkdownBlock } from '@ririv/agent-ui';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { formatConversationDeepLink } from '$lib/navigation/conversationDeepLink';
import * as m from '$lib/paraglide/messages.js';
import { conversationMarkdownReferences } from './conversationMarkdownReferences';
import { createTagHTML } from './Tag.svelte';

const knownLink = formatConversationDeepLink('known');
const missingLink = formatConversationDeepLink('missing');
const knownTitle = '目标会话';
const mounted: Array<{ component: ReturnType<typeof mount>; target: HTMLElement }> = [];

function renderMarkdown(content: string) {
  let blocks: MarkdownBlock[] = [];
  new MarkdownStreamPresenter((result) => (blocks = result.blocks)).update({
    itemKey: 'message', content, streaming: false,
  });
  const openExternalUrl = vi.fn();
  const context = new Map<symbol, unknown>(agentUiHostContext({
    openExternalUrl,
    localFileUrl: vi.fn(),
    markdownReferenceLinks: conversationMarkdownReferences,
  }));
  context.set(BRIDGE_CONTEXT_KEY, {
    getSessionSnapshot: () => ({ known: { sessionItem: { title: knownTitle } } }),
  });
  const target = document.body.appendChild(document.createElement('div'));
  const component = mount(MarkdownContent, { target, context, props: { blocks } });
  mounted.push({ component, target });
  flushSync();
  return { target, openExternalUrl };
}

afterEach(async () => {
  for (const { component, target } of mounted.splice(0)) {
    await unmount(component);
    target.remove();
  }
});

describe('消息中的会话深度链接', () => {
  it('同起始位置的多个 HTML 块可以同时挂载，不中断渲染', () => {
    const { target } = renderMarkdown('先写一段正文。\n\n<div>甲</div><div>乙</div>\n\n结束。');
    expect(target.textContent?.trim()).toMatch(/先写一段正文。\s*甲\s*乙\s*结束。/);
  });

  it('裸链接和 Markdown 链接共用输入栏样式，点击交给宿主处理', () => {
    const { target, openExternalUrl } = renderMarkdown(
      `看（${knownLink}）234\n\n[旧名字](${knownLink})`,
    );
    const links = [...target.querySelectorAll<HTMLAnchorElement>('a[data-markdown-reference]')];
    expect(links).toHaveLength(2);
    expect(target.querySelector('p')?.textContent?.trim()).toBe(`看（${knownTitle}）234`);
    const editorTemplate = document.createElement('template');
    editorTemplate.innerHTML = createTagHTML(knownTitle, 'conversation');
    const editorTag = editorTemplate.content.firstElementChild!;
    for (const link of links) {
      expect(link.getAttribute('href')).toBe(knownLink);
      expect(link.textContent?.trim()).toBe(knownTitle);
      const tag = link.querySelector('[data-tag-type="conversation"]')!;
      expect([...tag.classList]).toEqual([...editorTag.classList].filter((name) => name !== 'cursor-default'));
      expect(tag.lastElementChild?.className).toBe(editorTag.lastElementChild?.className);
      expect(tag.querySelector('svg path')?.getAttribute('d')).toBe(editorTag.querySelector('svg path')?.getAttribute('d'));
      const click = new MouseEvent('click', { bubbles: true, cancelable: true });
      expect(link.dispatchEvent(click)).toBe(false);
    }
    expect(openExternalUrl.mock.calls).toEqual([[knownLink], [knownLink]]);
  });

  it('未知标题的链接仍可点击，保留明确的 Markdown 名称，不展示会话 ID', () => {
    const { target } = renderMarkdown(`${missingLink}\n\n[**旧会话**](${missingLink})\n\n<${missingLink}>`);
    const links = [...target.querySelectorAll<HTMLAnchorElement>('a[data-markdown-reference]')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([missingLink, missingLink, missingLink]);
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      m.session_link_label(), '旧会话', m.session_link_label(),
    ]);
  });

  it('不改写行内代码、带查询参数的无效链接或其它链接里的文字', () => {
    const { target, openExternalUrl } = renderMarkdown(
      `\`${knownLink}\`\n\n${knownLink}?q=1\n\n[${knownLink}](https://example.test)`,
    );
    expect(target.querySelector('code')?.textContent).toBe(knownLink);
    expect(target.textContent).toContain(`${knownLink}?q=1`);
    expect(target.querySelector('a[data-markdown-reference]')).toBeNull();
    const link = target.querySelector('a')!;
    expect(link.textContent?.trim()).toBe(knownLink);
    link.click();
    expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith('https://example.test');
  });
});

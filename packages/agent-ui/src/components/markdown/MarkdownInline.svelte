<script lang="ts">
  import FormulaContent from './FormulaContent.svelte';
  import { formulaMarkdown } from '../../markdown/formulaMarkdown.js';
  import { useAgentUiHost, useConversationThreadScope } from '../../host.js';
  import MarkdownInline from './MarkdownInline.svelte';
  import MarkdownReferenceLink from './MarkdownReferenceLink.svelte';
  import MarkdownSvg from './MarkdownSvg.svelte';
  import { isSvgElementNode, serializeSvgNode } from '../../markdown/svgMarkup.js';
  import SiteIcon from '../ui/SiteIcon.svelte';
  import PreviewableImage from '../ui/PreviewableImage.svelte';
  import { markdownNodeKey } from './nodeKey.js';
  import { useProseTerms } from './termAnnotations.js';
  import type { MarkdownAstNode, NodeWithChildren } from './types.js';

  const host = useAgentUiHost();
  const readScope = useConversationThreadScope();
  const references = host.markdownReferenceLinks;
  const proseTerms = useProseTerms();

  let {
    nodes,
    allowLinks = true,
  }: {
    nodes: MarkdownAstNode[];
    allowLinks?: boolean;
  } = $props();

  type TextPart = { type: 'text'; text: string } | { type: 'reference'; href: string }
    | { type: 'term'; text: string; sources: readonly string[] };

  function textParts(text: string, node: object): TextPart[] {
    if (!allowLinks) return [{ type: 'text', text }];
    const links = (references?.findInText(text) ?? []).map(({ start, href }) => ({
      start, end: start + href.length, part: { type: 'reference', href } as const,
    }));
    const annotation = proseTerms?.(node);
    const terms = annotation?.ranges
      .filter(({ start, end }) => !links.some((link) => start < link.end && end > link.start))
      .map(({ start, end }) => ({
        start, end, part: { type: 'term', sources: annotation.sources, text: text.slice(start, end) } as const,
      })) ?? [];
    const parts: TextPart[] = [];
    let offset = 0;
    for (const { start, end, part } of [...links, ...terms].sort((a, b) => a.start - b.start)) {
      if (start > offset) parts.push({ type: 'text', text: text.slice(offset, start) });
      parts.push(part);
      offset = end;
    }
    if (offset < text.length) parts.push({ type: 'text', text: text.slice(offset) });
    return parts;
  }

  function plainLinkLabel(children: MarkdownAstNode[]): string {
    return children.map((child) => {
      if ('value' in child) return child.value;
      if ('children' in child) return plainLinkLabel(child.children as MarkdownAstNode[]);
      if (child.type === 'image') return child.alt ?? '';
      return '';
    }).join('');
  }

  function safeHref(url: string | undefined) {
    if (!url) return undefined;
    const normalized = url.trim().toLowerCase();
    if (normalized.startsWith('javascript:') || normalized.startsWith('vbscript:')) {
      return undefined;
    }
    return url;
  }

  function openExternalLink(event: MouseEvent, href: string) {
    event.preventDefault();
    const scope = readScope?.();
    if (scope && host.openMarkdownFileLink?.(scope, href)) return;
    void host.openExternalUrl(href);
  }
</script>

{#each nodes as node, index (markdownNodeKey(node, index))}
  {@const childNode = node as NodeWithChildren}
  {#if node.type === 'text'}
    {#each textParts(node.value, node) as part}
      {#if part.type === 'reference'}<MarkdownReferenceLink href={part.href} />{:else if part.type === 'term'}<button
        type="button" class="dictionary-term" onclick={(event) => host.markdownTermLookup?.open({
          type: 'matched', term: part.text, sources: part.sources, anchor: event.currentTarget,
        })}
      >{part.text}</button>{:else}{part.text}{/if}
    {/each}
  {:else if node.type === 'strong' && childNode.children}
    <strong><MarkdownInline nodes={childNode.children} {allowLinks} /></strong>
  {:else if node.type === 'emphasis' && childNode.children}
    <em><MarkdownInline nodes={childNode.children} {allowLinks} /></em>
  {:else if node.type === 'delete' && childNode.children}
    <del><MarkdownInline nodes={childNode.children} {allowLinks} /></del>
  {:else if node.type === 'inlineCode'}
    <code class="markdown-inline-code not-prose">{node.value}</code>
  {:else if node.type === 'break'}
    <br />
  {:else if node.type === 'linkReference' && childNode.children}
    <MarkdownInline nodes={childNode.children} allowLinks={false} />
  {:else if node.type === 'link'}
    {@const href = safeHref(node.url)}
    {@const children = node.children as MarkdownAstNode[]}
    {#if href && allowLinks && references?.matches(href)}
      <MarkdownReferenceLink {href} linkLabel={plainLinkLabel(children)} />
    {:else if href && allowLinks}
      <a {href} title={node.title ?? undefined} onclick={(event) => openExternalLink(event, href)}>
        <SiteIcon url={href} presentation="inline-link" /><MarkdownInline nodes={children} allowLinks={false} />
      </a>
    {:else}
      <span><MarkdownInline nodes={children} {allowLinks} /></span>
    {/if}
  {:else if node.type === 'image'}
    {@const src = safeHref(node.url)}
    {#if src && allowLinks}
      {#key src}
        <PreviewableImage {src} alt={node.alt ?? ''} title={node.title ?? undefined} />
      {/key}
    {:else if src}
      <img {src} alt={node.alt ?? ''} title={node.title ?? undefined} />
    {/if}
  {:else if node.type === 'inlineMath'}
    <span data-message-formula={formulaMarkdown(node)}>
      <FormulaContent formula={node} presentation="message" />
    </span>
  {:else if node.type === 'htmlElement' && 'tagName' in node && node.tagName === 'br'}
    <br />
  {:else if node.type === 'htmlElement' && 'tagName' in node && node.tagName === 'u' && childNode.children}
    <u><MarkdownInline nodes={childNode.children} {allowLinks} /></u>
  {:else if isSvgElementNode(node)}
    <MarkdownSvg source={serializeSvgNode(node)} inline />
  {:else if childNode.children}
    <MarkdownInline nodes={childNode.children} {allowLinks} />
  {/if}
{/each}

<style>
  .dictionary-term {
    display: inline;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
    text-decoration: underline dotted;
    text-underline-offset: 0.18em;
  }
</style>

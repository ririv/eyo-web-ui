<script lang="ts">
  import type { MarkdownBlock } from '../../markdown/index.js';
  import MarkdownCodeBlock from './MarkdownCodeBlock.svelte';
  import MarkdownNode from './MarkdownNode.svelte';
  import type { MarkdownAstNode } from './types.js';
  import InteractivePreview from './InteractivePreview.svelte';
  import { parseVisualizeMarker } from '../../markdown/visualizeMarker.js';
  import { isSvgElementNode } from '../../markdown/svgMarkup.js';
  import MarkdownSvg from './MarkdownSvg.svelte';
  import * as m from '../../paraglide/messages.js';

  let { block }: { block: MarkdownBlock } = $props();
  const marker = $derived(
    block.node.type === 'paragraph'
      ? parseVisualizeMarker(block.rawText)
      : ({ type: 'none' } as const),
  );
  const svgSource = $derived(blockSvgSource(block));

  // 独立成块的 SVG 用源码渲染：节点树会丢掉 <style>，流式时还会把半截标签当成文本。
  function blockSvgSource(current: MarkdownBlock): string | null {
    const node = current.node as { type: string; children?: unknown[] };
    if (isSvgElementNode(node)) {
      const start = node.data?.rawHtml ? current.rawText.indexOf(node.data.rawHtml) : -1;
      return start > 0 ? current.rawText.slice(start) : current.rawText;
    }
    if (node.type !== 'paragraph' || !/^\s*<svg[\s>]/i.test(current.rawText)) return null;
    if (current.status === 'pending') return current.rawText;
    return node.children?.length === 1 && isSvgElementNode(node.children[0]) ? current.rawText : null;
  }
</script>

{#if marker.type === 'file'}
  <InteractivePreview preview={marker} />
{:else if marker.type === 'pending'}
  <span role="status">{m.interactive_preview_pending()}</span>
{:else if marker.type === 'invalid'}
  <span>{m.interactive_preview_invalid()}</span>
{:else if svgSource !== null}
  <MarkdownSvg source={svgSource} streaming={block.status === 'pending'} />
{:else if block.node.type === 'code'}
  <MarkdownCodeBlock {block} />
{:else}
  <MarkdownNode node={block.node as MarkdownAstNode} />
{/if}

<script lang="ts">
  import type {
    Blockquote,
    Heading,
    List,
    ListItem,
    Paragraph,
    Table,
    TableCell,
    TableRow,
  } from 'mdast';
  import MarkdownFormula from './MarkdownFormula.svelte';
  import { isSvgElementNode, serializeSvgNode } from '../../markdown/svgMarkup.js';
  import MarkdownSvg from './MarkdownSvg.svelte';
  import MarkdownInline from './MarkdownInline.svelte';
  import MarkdownNode from './MarkdownNode.svelte';
  import HorizontalOverlayScrollArea from '../ui/HorizontalOverlayScrollArea.svelte';
  import * as m from '../../paraglide/messages.js';
  import { markdownNodeKey } from './nodeKey.js';
  import type { MarkdownAstNode, MathNode } from './types.js';

  let {
    node,
    tableSection = 'body',
  }: {
    node: MarkdownAstNode;
    tableSection?: 'head' | 'body';
  } = $props();
</script>

{#snippet inline(children: MarkdownAstNode[])}
  <MarkdownInline nodes={children} />
{/snippet}

{#snippet childrenOf(children: MarkdownAstNode[])}
  {#each children as child, index (markdownNodeKey(child, index))}
    <MarkdownNode node={child} />
  {/each}
{/snippet}

{#if node.type === 'paragraph'}
  {@const paragraph = node as Paragraph}
  <p>{@render inline(paragraph.children as MarkdownAstNode[])}</p>
{:else if node.type === 'heading'}
  {@const heading = node as Heading}
  {#if heading.depth === 1}
    <h1>{@render inline(heading.children as MarkdownAstNode[])}</h1>
  {:else if heading.depth === 2}
    <h2>{@render inline(heading.children as MarkdownAstNode[])}</h2>
  {:else if heading.depth === 3}
    <h3>{@render inline(heading.children as MarkdownAstNode[])}</h3>
  {:else if heading.depth === 4}
    <h4>{@render inline(heading.children as MarkdownAstNode[])}</h4>
  {:else if heading.depth === 5}
    <h5>{@render inline(heading.children as MarkdownAstNode[])}</h5>
  {:else}
    <h6>{@render inline(heading.children as MarkdownAstNode[])}</h6>
  {/if}
{:else if node.type === 'blockquote'}
  {@const blockquote = node as Blockquote}
  <blockquote>{@render childrenOf(blockquote.children as MarkdownAstNode[])}</blockquote>
{:else if node.type === 'list'}
  {@const list = node as List}
  {#if list.ordered}
    <ol start={list.start ?? undefined}>
      {@render childrenOf(list.children as MarkdownAstNode[])}
    </ol>
  {:else}
    <ul>{@render childrenOf(list.children as MarkdownAstNode[])}</ul>
  {/if}
{:else if node.type === 'listItem'}
  {@const item = node as ListItem}
  <li>
    {#if item.checked !== null && item.checked !== undefined}
      <input type="checkbox" checked={item.checked} disabled />
    {/if}
    {@render childrenOf(item.children as MarkdownAstNode[])}
  </li>
{:else if node.type === 'table'}
  {@const table = node as Table}
  <HorizontalOverlayScrollArea
    label={m.scrollbar_table_horizontal()}
    class="not-prose"
    contentClass="inline-block min-w-full"
  >
    <table class="markdown-table w-full border-collapse">
      {#if table.children[0]}
        <thead>
          <MarkdownNode node={table.children[0] as MarkdownAstNode} tableSection="head" />
        </thead>
      {/if}
      <tbody>
        {#each table.children.slice(1) as row, index (markdownNodeKey(row as MarkdownAstNode, index))}
          <MarkdownNode node={row as MarkdownAstNode} tableSection="body" />
        {/each}
      </tbody>
    </table>
  </HorizontalOverlayScrollArea>
{:else if node.type === 'tableRow'}
  {@const row = node as TableRow}
  <tr>
    {#each row.children as cell, index (markdownNodeKey(cell as MarkdownAstNode, index))}
      <MarkdownNode node={cell as MarkdownAstNode} {tableSection} />
    {/each}
  </tr>
{:else if node.type === 'tableCell'}
  {@const cell = node as TableCell}
  {#if tableSection === 'head'}
    <th class="markdown-table-cell markdown-table-header text-left">
      {@render inline(cell.children as MarkdownAstNode[])}
    </th>
  {:else}
    <td class="markdown-table-cell align-top">
      {@render inline(cell.children as MarkdownAstNode[])}
    </td>
  {/if}
{:else if node.type === 'thematicBreak'}
  <hr />
{:else if node.type === 'math'}
  {@const math = node as MathNode}
  <MarkdownFormula source={math.value} />
{:else if isSvgElementNode(node)}
  <MarkdownSvg source={serializeSvgNode(node)} />
{:else if 'children' in node}
  {@render inline(node.children as MarkdownAstNode[])}
{/if}

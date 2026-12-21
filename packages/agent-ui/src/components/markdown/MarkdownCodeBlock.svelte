<script lang="ts">
  import { onMount } from 'svelte';
  import { highlightCode, subscribeCodeHighlightLanguages } from '@ririv/shared-kit';
  import type { Code } from 'mdast';
  import type { MarkdownBlock } from '../../markdown/index.js';
  import CopyButton from '../ui/CopyButton.svelte';
  import HorizontalOverlayScrollArea from '../ui/HorizontalOverlayScrollArea.svelte';
  import * as m from '../../paraglide/messages.js';
  import CodeSurface from '../code/CodeSurface.svelte';
  import MarkdownECharts from './MarkdownECharts.svelte';

  let { block }: { block: MarkdownBlock } = $props();

  const node = $derived(block.node as Code);
  const displayLang = $derived((node.lang || '').trim());
  const lang = $derived(displayLang.toLowerCase());
  const code = $derived(node.value || '');
  const isStreaming = $derived(block.status === 'pending');
  const isMermaid = $derived(lang === 'mermaid');
  const isECharts = $derived(lang === 'echarts');
  let languageRevision = $state(0);
  let mermaidLoadFailed = $state(false);

  $effect(() => {
    if (!isMermaid) return;
    let active = true;
    void import('../../markdown/mermaid-element.js')
      .then(({ registerMermaidElement }) => {
        if (active) registerMermaidElement();
      })
      .catch(() => {
        if (active) mermaidLoadFailed = true;
      });
    return () => { active = false; };
  });

  onMount(() =>
    subscribeCodeHighlightLanguages(() => {
      languageRevision += 1;
    }),
  );

  const highlightedCode = $derived.by(() => {
    void languageRevision;
    return isStreaming ? { type: 'plain' as const, code } : highlightCode(code, lang);
  });
</script>

{#if isMermaid}
  {#if mermaidLoadFailed}
    <p role="status">{m.mermaid_render_failed()}</p>
  {:else}
    <mermaid-block
      uid={block.renderKey}
      {code}
      lang={displayLang || 'mermaid'}
      streaming={String(isStreaming)}
    ></mermaid-block>
  {/if}
{:else if isECharts}
  <CodeSurface>
    {#snippet title()}
      <span class="chat-caption-text font-medium">{m.echarts_title()}</span>
    {/snippet}
    {#snippet copyAction()}
      {#if !isStreaming}<CopyButton content={code} />{/if}
    {/snippet}
    {#if isStreaming}
      <p class="m-0 px-3 py-2 text-sm text-text-tertiary" role="status">{m.echarts_receiving()}</p>
    {:else}
      <MarkdownECharts source={code} />
    {/if}
  </CodeSurface>
{:else}
  <CodeSurface>
    {#snippet title()}
      <span class="chat-caption-text font-mono font-bold tracking-wider">
        {displayLang || 'code'}
      </span>
    {/snippet}
    {#snippet copyAction()}
      <CopyButton content={code} />
    {/snippet}
    <HorizontalOverlayScrollArea
      label={m.scrollbar_code_horizontal()}
      revealOnClick
      class="overscroll-x-contain"
      contentClass="flow-root w-max min-w-full"
    >
      <pre class="chat-code-text m-0 px-3 py-1">{#if highlightedCode.type === 'highlighted'}<code
            class="hljs {highlightedCode.language} !p-0">{@html highlightedCode.html}</code
          >{:else}<code class="!p-0">{highlightedCode.code}</code>{/if}</pre>
    </HorizontalOverlayScrollArea>
  </CodeSurface>
{/if}

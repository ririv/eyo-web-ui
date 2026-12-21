<script lang="ts">
  import { Globe, Search } from '@lucide/svelte';
  import { useAgentEventThread, useAgentUiHost } from '../../host.js';
  import type { WebSearchCallDetails, WebSearchItem } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import SiteIcon from '../ui/SiteIcon.svelte';
  import { rawToolCall, toolArguments } from './tool-arguments/arguments.js';
  import { AGENT_EVENT_ICON_CLASS, AGENT_EVENT_ICON_SIZE } from './styles.js';
  import { searchOutputPages } from './webSearchOutput.js';
  import { useAgentEventRunning } from './agentEventActivity.js';

  let {
    data,
    expanded,
    lineClass,
    onToggle,
  }: {
    data: WebSearchItem;
    expanded: boolean;
    lineClass: string;
    onToggle: (event: MouseEvent) => void;
  } = $props();

  const host = useAgentUiHost();
  const isRunning = useAgentEventRunning();
  const readThread = useAgentEventThread();
  const threadId = $derived(readThread());
  const readableCallId = $derived(data.canReadCall ? data.id : null);
  let details = $state<{ type: 'idle' } | { type: 'loaded'; call: WebSearchCallDetails | null } | { type: 'failed' }>({ type: 'idle' });
  $effect(() => {
    // 切换模型或权限会重新发布事件对象，但不能清空同一调用的输出并重播展开动画。
    const callId = readableCallId;
    const requestThreadId = threadId;
    details = { type: 'idle' };
    if (!callId || !requestThreadId || !host.readWebSearchCall) return;
    let disposed = false;
    void host.readWebSearchCall(requestThreadId, callId).then(
      (call) => { if (!disposed) details = { type: 'loaded', call }; },
      () => { if (!disposed) details = { type: 'failed' }; },
    );
    return () => { disposed = true; };
  });

  const call = $derived(details.type === 'loaded' ? details.call : null);
  const results = $derived.by(() => {
    const pages = new Map(data.results.map((page) => [page.url, page]));
    for (const page of call ? searchOutputPages(call) : []) {
      if (!pages.has(page.url)) pages.set(page.url, page);
    }
    return [...pages.values()];
  });
  const failure = $derived(call?.failed && typeof call.output === 'string' ? call.output : null);
  const hasDetails = $derived(results.length > 0 || failure !== null);
  const rawArguments = $derived(call ? rawToolCall(call.arguments, call.output) : toolArguments(data.arguments ?? null));
  const label = $derived.by(() => {
    switch (data.actionType) {
      case 'openPage':
        return m.msg_web_open_page();
      case 'findInPage':
        return m.msg_web_find_in_page();
      case 'search':
      case 'other':
        return m.msg_web_search();
    }
  });

  function openResult(event: MouseEvent, url: string) {
    event.preventDefault();
    void host.openExternalUrl(url);
  }
</script>

{#snippet resultList()}
  <ul class="web-result-grid py-1" aria-label={m.msg_web_search()}>
  {#each results as result (result.url)}
      <li class="min-w-0">
        <a
          class="web-result-link chat-agent-event-text flex min-h-8 min-w-0 items-center gap-1.5 rounded-full bg-surface-hover px-2.5 py-1 transition-colors hover:bg-surface-active"
          href={result.url}
          title={result.title}
          onclick={(event) => openResult(event, result.url)}
        >
          <SiteIcon url={result.url} presentation="search-result" {expanded} />
          <span class="flex min-w-0 flex-col">
            <span class="truncate">{result.title}</span>
            <span class="truncate text-xs text-text-tertiary">{new URL(result.url).hostname}</span>
          </span>
        </a>
      </li>
    {/each}
  </ul>
{/snippet}

<AgentEventRow
  expanded={hasDetails && expanded}
  {rawArguments}
  interactive={hasDetails}
  showChevron={hasDetails}
  onclick={onToggle}
  {lineClass}
>
  {#snippet icon()}
    {#if data.actionType === 'search'}
      <Search size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.web} />
    {:else}
      <Globe size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.web} />
    {/if}
  {/snippet}
  {#snippet title()}
    {@const title = failure !== null ? m.msg_web_search_failed()
      : isRunning() ? m.msg_web_search_running()
      : details.type === 'failed' ? m.msg_web_search_details_failed() : label}
    {#if data.detail}
      <ToolCallTitle name={title} title={data.detail}>
        {#snippet detail()}
          <span class="block min-w-0 truncate">{data.detail}</span>
        {/snippet}
      </ToolCallTitle>
    {:else}
      <ToolCallTitle name={title} />
    {/if}
  {/snippet}
  {#snippet children()}
    {#if failure !== null}
      <p class="line-clamp-2 text-sm text-text-secondary">{failure}</p>
    {/if}
    {#if results.length > 0}{@render resultList()}{/if}
  {/snippet}
</AgentEventRow>

<style>
  .web-result-link {
    color: var(--color-text-secondary);
  }

  .web-result-grid {
    display: grid;
    gap: 0.5rem;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, max(9rem, calc((100% - 1rem) / 3))), 1fr));
  }
</style>

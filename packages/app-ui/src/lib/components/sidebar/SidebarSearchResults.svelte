<script lang="ts">
  import * as m from '$lib/paraglide/messages.js';
  import type { SidebarSearch } from './sidebarSearch.svelte';
  import { SIDEBAR_MENU_ITEM_CLASS } from './sidebarTaskStyles';

  let { search, onSelect }: { search: SidebarSearch; onSelect: (id: string) => void } = $props();

  // 摘要来自后端；这里只按字面量标记片段，不参与匹配或筛选结果。
  let snippetPattern = $derived(
    search.normalizedQuery
      ? new RegExp('(' + search.normalizedQuery.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&') + ')', 'iu')
      : null,
  );

  const statusClass = 'px-2 py-3 text-center text-xs text-text-tertiary';
  const actionClass = SIDEBAR_MENU_ITEM_CLASS + ' justify-center';
</script>

{#each search.rows as row (row.id)}
  <button
    type="button"
    class="{SIDEBAR_MENU_ITEM_CLASS} min-h-10 flex-col !items-start !gap-0.5 text-left"
    onclick={() => onSelect(row.id)}
  >
    <span class="w-full truncate">{row.title}</span>
    {#if row.snippet}
      <span class="line-clamp-2 w-full text-xs break-words text-text-tertiary">
        {#each snippetPattern ? row.snippet.split(snippetPattern) : [row.snippet] as part, index (index)}
          {#if index % 2}<mark class="rounded-sm bg-surface-selected text-text-primary">{part}</mark>{:else}{part}{/if}
        {/each}
      </span>
    {/if}
  </button>
{/each}
{#if search.titleStatus === 'loading'}
  <div role="status" class={statusClass}>{m.sidebar_search_title_loading()}</div>
{:else if search.titleStatus === 'error'}
  <div role="status" class={statusClass}>{m.sidebar_search_title_failed()}</div>
{/if}
{#if search.historyStatus === 'loading'}
  <div role="status" class={statusClass}>{m.sidebar_search_loading()}</div>
{:else if search.historyStatus === 'error'}
  <div role="status" class={statusClass}>{m.sidebar_search_failed()}</div>
{/if}
{#if search.titleStatus === 'error' || search.historyStatus === 'error'}
  <button type="button" class={actionClass} onclick={search.retry}>
    {m.sidebar_search_retry()}
  </button>
{/if}
{#if search.noResults}
  <div role="status" class="px-2 pt-6 pb-2 text-center text-xs text-text-tertiary">
    {m.sidebar_search_no_results()}
  </div>
  {#if search.state.kind === 'open' && search.state.scope === 'title'}
    <button type="button" class={actionClass} onclick={search.searchMessagesFromEmpty}>
      {m.sidebar_search_messages_placeholder()}
    </button>
  {/if}
{/if}
{#if search.hasMore}
  <button type="button" class={actionClass} onclick={search.loadMore}>
    {m.sidebar_search_more()}
  </button>
{/if}

<script lang="ts">
  import type { Component } from 'svelte';
  import type { DictionaryFailure, DictionaryPort, DictionarySearchHit } from './contract';
  import { copy } from './copy';
  import DictionaryPanel from './DictionaryPanel.svelte';

  let { port, readLanguage, sourceIds, SearchField }: {
    port: DictionaryPort;
    readLanguage: () => 'en' | 'zh';
    sourceIds: readonly string[];
    SearchField: Component<{ placeholder: string; type: 'search'; value?: string }, Record<never, never>, 'value'>;
  } = $props();
  type Results = { type: 'idle' } | { type: 'searching' } | DictionaryFailure
    | { type: 'ready'; hits: readonly DictionarySearchHit[] };
  let results = $state<Results>({ type: 'idle' });
  let query = $state('');
  let selection = $state<{ hit: DictionarySearchHit; heading: string } | null>(null);
  const labels = $derived(copy[readLanguage()]);
  const tooLong = $derived(Array.from(query.trim()).length > 128);
  const canSearch = $derived(query.trim() !== '' && !tooLong && results.type !== 'searching');
  let alive = true;
  $effect(() => () => { alive = false; });

  async function search(event: SubmitEvent) {
    event.preventDefault();
    if (!canSearch) return;
    const submitted = query.trim();
    selection = null;
    results = { type: 'searching' };
    try {
      const reply = await port.request({ type: 'search', ids: sourceIds, query: submitted });
      if (!alive) return;
      results = submitted !== query.trim() ? { type: 'idle' }
        : reply.type === 'searchResults' ? { type: 'ready', hits: reply.hits }
        : reply.type === 'invalidSelection' || reply.type === 'unavailable' ? reply : { type: 'failed' };
    } catch {
      if (alive) results = submitted === query.trim() ? { type: 'failed' } : { type: 'idle' };
    }
  }
</script>

<section class="space-y-2" aria-label={labels.searchHeadwords}>
  <form class="flex items-center gap-2" onsubmit={search}>
    <div class="min-w-0 flex-1">
      <SearchField placeholder={labels.searchHeadwords} type="search" bind:value={query} />
    </div>
    <button class="min-h-10 rounded-full bg-surface-active px-4 text-sm font-medium text-text-primary disabled:opacity-50"
      type="submit" disabled={!canSearch}>{labels.search}</button>
  </form>
  {#if tooLong}
    <p class="text-sm text-text-secondary" role="status">{labels.searchTooLong}</p>
  {:else if results.type === 'searching'}
    <p class="text-sm text-text-secondary" role="status">{labels.searching}</p>
  {:else if results.type === 'ready'}
    {#if results.hits.length}
      <ul class="m-0 list-none rounded-list-row bg-surface-translucent px-3">
        {#each results.hits as hit (JSON.stringify([hit.dictionaryId, hit.headword]))}
          <li class="not-last:border-b not-last:border-border-subtle">
            <button type="button" class="flex min-h-[var(--app-list-row-height)] w-full flex-wrap items-baseline justify-between gap-x-3 break-all py-[var(--app-list-row-padding)] text-left text-sm text-text-primary"
              aria-expanded={selection?.hit.dictionaryId === hit.dictionaryId && selection.hit.headword === hit.headword}
              onclick={() => {
                selection = selection?.hit.dictionaryId === hit.dictionaryId && selection.hit.headword === hit.headword
                  ? null : { hit, heading: hit.headword };
              }}>
              <span>{hit.headword}</span>
              <span class="text-text-secondary">{hit.dictionaryTitle}</span>
            </button>
            {#if selection && selection.hit.dictionaryId === hit.dictionaryId && selection.hit.headword === hit.headword}
              <div class="mb-2 rounded-list-row bg-surface-muted">
                <DictionaryPanel {port} {readLanguage}
                  readSources={() => [hit.dictionaryId]}
                  readTerm={() => ({ term: hit.headword, revision: 0 })}
                  readPanelHeading={() => selection?.heading === hit.headword ? null : selection?.heading ?? null}
                  setHeading={(heading) => {
                    if (selection?.hit.dictionaryId === hit.dictionaryId && selection.hit.headword === hit.headword) {
                      selection.heading = heading;
                    }
                  }} />
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {:else}
      <p class="text-sm text-text-secondary" role="status">{labels.noSearchResults}</p>
    {/if}
  {:else if results.type !== 'idle'}
    <p class="text-sm text-text-secondary" role="alert">{labels[results.type]}</p>
  {/if}
</section>

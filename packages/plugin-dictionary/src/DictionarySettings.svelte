<script lang="ts">
  import type { Component, ComponentProps, Snippet } from 'svelte';
  import { readDictionaryCatalog, type DictionaryCatalog } from './catalog';
  import type { DictionaryFailure, DictionaryListRow, DictionaryPort, DictionaryPreference } from './contract';
  import { copy } from './copy';
  import DictionarySearch from './DictionarySearch.svelte';

  let { port, readLanguage, readPreferences, savePreferences, OrderList, AddButton, SearchField }: {
    port: DictionaryPort;
    readLanguage: () => 'en' | 'zh';
    readPreferences: () => readonly DictionaryPreference[];
    savePreferences: (preferences: readonly DictionaryPreference[]) => void;
    OrderList: Component<{
      label: string; rows: readonly DictionaryListRow[];
      onToggle: (id: string, enabled: boolean) => void; onReorder: (ids: string[]) => void;
      actionRow: Snippet;
    }>;
    AddButton: Component<{ label: string; placement: 'inside'; disabled: boolean; onclick: () => void }>;
    SearchField: ComponentProps<typeof DictionarySearch>['SearchField'];
  } = $props();
  let catalog = $state<DictionaryCatalog>({ type: 'loading' });
  let picker = $state<{ type: 'idle' | 'choosing' } | DictionaryFailure>({ type: 'idle' });
  let alive = true;
  const labels = $derived(copy[readLanguage()]);
  const rows = $derived.by<DictionaryListRow[]>(() => {
    if (catalog.type !== 'ready') return [];
    const remaining = new Map(catalog.dictionaries.map((item) => [item.id, item]));
    const ordered = readPreferences().flatMap(({ id, enabled }) => {
      const item = remaining.get(id);
      if (!item) return [];
      remaining.delete(id);
      return [{ id, enabled, name: item.title }];
    });
    return [...ordered, ...[...remaining.values()].map(({ id, title }) => ({ id, name: title, enabled: false }))];
  });
  const sourceIds = $derived(rows.filter((item) => item.enabled).map((item) => item.id));

  function toggleDictionary(id: string, enabled: boolean) {
    savePreferences(rows.map((item) => ({ id: item.id, enabled: item.id === id ? enabled : item.enabled })));
  }

  function reorderDictionaries(ids: string[]) {
    const enabled = new Map(rows.map((item) => [item.id, item.enabled]));
    savePreferences(ids.map((id) => {
      const checked = enabled.get(id);
      if (checked === undefined) throw new Error('排序引用了未知词典');
      return { id, enabled: checked };
    }));
  }

  $effect(() => {
    void readDictionaryCatalog(port).then((next) => { if (alive) catalog = next; });
    return () => { alive = false; };
  });

  async function chooseLibrary() {
    picker = { type: 'choosing' };
    try {
      const reply = await port.chooseLibrary();
      if (reply.type === 'selected') {
        if (alive) catalog = { type: 'loading' };
        const next = await readDictionaryCatalog(port);
        if (next.type === 'ready') {
          const ids = new Set(next.dictionaries.map(({ id }) => id));
          const previous = readPreferences();
          const retained = previous.filter(({ id }) => ids.has(id));
          if (retained.length !== previous.length) savePreferences(retained);
        }
        if (alive) catalog = next;
      }
      if (!alive) return;
      picker = reply.type === 'selected' || reply.type === 'cancelled' ? { type: 'idle' } : reply;
    } catch {
      if (alive) picker = { type: 'failed' };
    }
  }
</script>

<section class="space-y-3" aria-label={labels.settings}>
  <h2 class="text-sm font-semibold text-text-primary">{labels.settings}</h2>
  {#if catalog.type === 'loading'}
    <p class="text-sm text-text-secondary" role="status">{labels.loadingList}</p>
  {:else if catalog.type !== 'ready'}
    <p class="text-sm text-text-secondary" role="alert">{labels[catalog.type]}</p>
  {:else if catalog.directory === null}
    <p class="text-sm text-text-secondary">{labels.noDictionary}</p>
  {:else}
    <p class="text-sm text-text-secondary break-all">{catalog.directory}</p>
    <p class="text-sm text-text-secondary">{catalog.dictionaries.length === 0 ? labels.emptyLibrary : labels.chooseDictionary}</p>
  {/if}
  <OrderList label={labels.dictionary} {rows} onToggle={toggleDictionary} onReorder={reorderDictionaries}>
    {#snippet actionRow()}
      <AddButton label={catalog.type === 'ready' && catalog.directory !== null ? labels.changeLibrary : labels.chooseLibrary}
        placement="inside" disabled={picker.type === 'choosing' || catalog.type === 'loading'} onclick={() => void chooseLibrary()} />
    {/snippet}
  </OrderList>
  {#if picker.type !== 'idle'}
    <p class="text-sm text-text-secondary" role="status">{labels[picker.type]}</p>
  {:else}
    <p class="text-sm text-text-secondary">{labels.libraryHint}</p>
  {/if}
</section>

{#if sourceIds.length}
  {#key JSON.stringify(sourceIds)}
    <DictionarySearch {port} {readLanguage} {sourceIds} {SearchField} />
  {/key}
{/if}

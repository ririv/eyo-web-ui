<script lang="ts">
  import { untrack } from 'svelte';
  import { articleParts, type ArticlePart } from './article';
  import { readDictionaryCatalog, type DictionaryCatalog } from './catalog';
  import type { DictionaryFailure, DictionaryInfo, DictionaryPort } from './contract';
  import { copy } from './copy';

  let { port, readTerm, readPanelHeading, setHeading, readLanguage, readSources }: {
    port: DictionaryPort;
    readTerm: () => { term: string; revision: number } | null;
    readPanelHeading: () => string | null;
    setHeading: (heading: string) => void;
    readLanguage: () => 'en' | 'zh';
    readSources: () => readonly string[];
  } = $props();
  const labels = $derived(copy[readLanguage()]);
  const panelHeading = $derived(readPanelHeading());
  type Entry = { type: 'found'; dictionary: DictionaryInfo; parts: ArticlePart[] }
    | { type: 'notFound' } | DictionaryFailure;
  type Result = { type: 'idle' }
    | { type: 'loading'; previous: Entry | null }
    | { type: 'ready'; entry: Entry };
  let catalog = $state<DictionaryCatalog>({ type: 'loading' });
  const dictionaries = $derived.by(() => {
    if (catalog.type !== 'ready') return [];
    const catalogById = new Map(catalog.dictionaries.map((item) => [item.id, item]));
    return readSources().flatMap((id) => {
      const dictionary = catalogById.get(id);
      return dictionary ? [dictionary] : [];
    });
  });
  let result = $state<Result>({ type: 'idle' });
  const entry = $derived(result.type === 'ready' ? result.entry : result.type === 'loading' ? result.previous : null);
  let trail = $state<string[]>([]);
  let request = 0;
  let alive = true;

  $effect(() => {
    void readDictionaryCatalog(port).then((next) => { if (alive) catalog = next; });
    return () => { alive = false; request++; };
  });

  $effect(() => {
    const intent = readTerm();
    if (intent) trail = [intent.term];
  });

  $effect(() => {
    const enabled = dictionaries;
    const term = trail.at(-1);
    untrack(() => void lookup(enabled, term));
  });

  async function lookup(enabled: readonly DictionaryInfo[], term: string | undefined) {
    const sequence = ++request;
    if (!enabled.length || !term) {
      result = { type: 'idle' };
      return;
    }
    // 等查询返回再换标题和正文，避免先缩成加载占位、再展开到下一条释义。
    if (!entry) setHeading(term);
    result = { type: 'loading', previous: entry };
    try {
      for (const dictionary of enabled) {
        const reply = await port.request({ type: 'lookup', id: dictionary.id, term });
        if (sequence !== request) return;
        if (reply.type === 'notFound') continue;
        setHeading(reply.type === 'found' ? reply.headword : term);
        result = { type: 'ready', entry: reply.type === 'found'
          ? { type: 'found', dictionary, parts: articleParts(reply.markup) }
          : reply.type === 'catalog' || reply.type === 'matches' || reply.type === 'searchResults'
            ? { type: 'failed' } : reply };
        return;
      }
      setHeading(term);
      result = { type: 'ready', entry: { type: 'notFound' } };
    } catch {
      if (sequence !== request) return;
      setHeading(term);
      result = { type: 'ready', entry: { type: 'failed' } };
    }
  }
</script>

<section class="pb-3" aria-label={labels.dictionary}>
  {#if panelHeading}
    <h2 class="break-words px-4 pb-2 pt-4 text-base font-semibold leading-tight text-text-primary">{panelHeading}</h2>
  {/if}
  {#if dictionaries.length > 0}
    {#if entry?.type === 'found' || trail.length > 1}
    <div class="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 bg-surface-muted px-4 py-1 text-[0.8rem] text-text-secondary">
      {#if entry?.type === 'found'}
        <span class="min-w-0 flex-1 break-words">{entry.dictionary.title}</span>
      {/if}
      {#if trail.length > 1}
        <button class="min-h-8" type="button" onclick={() => (trail = trail.slice(0, -1))}>← {labels.back}</button>
      {/if}
    </div>
    {/if}
    <div class="selectable-content px-4 pt-3 pb-2" aria-live="polite" aria-busy={result.type === 'loading'}>
      {#if entry?.type === 'found'}
        <div class="whitespace-pre-line break-words leading-relaxed">
          {#each entry.parts as part}
            {#if part.type === 'text'}{part.text}{:else}
              <button type="button" class="inline cursor-pointer border-0 bg-transparent text-[color:var(--color-chat-markdown-link)] underline decoration-dotted underline-offset-4"
                onclick={() => (trail = [...trail, part.term])}>{part.label}</button>
            {/if}
          {/each}
        </div>
      {:else if entry?.type === 'notFound'}
        <p class="text-text-secondary">{labels.noMatch}</p>
      {:else if entry}
        <p class="text-text-secondary">{labels[entry.type]}</p>
      {:else}
        <p class="text-text-secondary">{result.type === 'loading' ? labels.loading : labels.lookupHint}</p>
      {/if}
    </div>
  {:else}
    <p class="px-4 text-text-secondary" role="status">{catalog.type === 'loading'
      ? labels.loadingList : catalog.type === 'ready' ? labels.settingsHint : labels[catalog.type]}</p>
  {/if}
</section>

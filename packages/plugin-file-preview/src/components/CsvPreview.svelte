<script lang="ts">
  import Papa from 'papaparse';
  import { FileSpreadsheet, AlertCircle, LayoutList, Table2 } from '@lucide/svelte';
  import CsvCardView from './CsvCardView.svelte';
  import * as m from '../paraglide/messages.js';

  let {
    rawContent,
    isTsv = false,
  }: {
    rawContent: string;
    isTsv?: boolean;
  } = $props();

  let headers = $state<string[]>([]);
  let rows = $state<Record<string, string>[]>([]);
  let error = $state<string | null>(null);
  let viewMode = $state<'table' | 'cards'>('table');

  // 使用 $derived 或 $effect 自动解析传入的原始字符串
  $effect(() => {
    if (rawContent) {
      error = null;
      Papa.parse<Record<string, string>>(rawContent, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          headers = results.meta.fields || [];
          rows = results.data;
        },
        error: (err: Error) => {
          error = err.message;
        },
      });
    }
  });
</script>

<div class="flex h-full flex-col overflow-hidden bg-bg-primary">
  <!-- Info Header -->
  <div
    class="flex h-[40px] shrink-0 items-center justify-between border-b border-border-primary bg-bg-secondary/50 px-4"
  >
    <div class="flex items-center gap-3">
      <div class="mr-0.5 flex items-center gap-2 border-r border-border-primary/50 pr-1.5">
        <FileSpreadsheet size={14} class="text-accent" />
        <span
          class="text-[10px] font-bold tracking-widest whitespace-nowrap text-text-tertiary uppercase"
        >
          {isTsv ? 'TSV' : 'CSV'}
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        {#if rows.length > 0}
          <span
            class="rounded-full border border-border-primary/30 bg-bg-tertiary px-2 py-0.5 text-[9px] font-bold text-text-muted uppercase"
          >
            {m.git_csv_rows({ count: rows.length })}
          </span>
        {/if}

        {#if !error && headers.length > 0}
          <span
            class="rounded-full border border-border-primary/30 bg-bg-tertiary px-2 py-0.5 text-[9px] font-bold text-text-muted uppercase"
          >
            {m.git_csv_cols({ count: headers.length })}
          </span>
        {/if}
      </div>
    </div>

    <div
      class="flex items-center gap-1 rounded-lg border border-border-primary/50 bg-bg-tertiary p-0.5 shadow-inner"
    >
      <button
        class="rounded-md p-1 transition-all {viewMode === 'table'
          ? 'bg-bg-primary text-accent shadow-sm'
          : 'text-text-muted hover:text-text-secondary'}"
        onclick={() => (viewMode = 'table')}
        title={m.git_csv_table_view()}
        aria-label={m.git_csv_table_view()}
        aria-pressed={viewMode === 'table'}
      >
        <Table2 size={14} />
      </button>
      <button
        class="rounded-md p-1 transition-all {viewMode === 'cards'
          ? 'bg-bg-primary text-accent shadow-sm'
          : 'text-text-muted hover:text-text-secondary'}"
        onclick={() => (viewMode = 'cards')}
        title={m.git_csv_card_view()}
        aria-label={m.git_csv_card_view()}
        aria-pressed={viewMode === 'cards'}
      >
        <LayoutList size={14} />
      </button>
    </div>
  </div>

  <div class="scrollbar-hide relative flex-1 overflow-auto">
    {#if error}
      <div class="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center">
        <AlertCircle size={32} class="text-danger/50" />
        <p class="text-sm font-medium text-text-primary">{error}</p>
      </div>
    {:else if rows.length > 0}
      {#if viewMode === 'table'}
        <!-- The Table -->
        <table class="w-full border-collapse text-left">
          <thead>
            <tr class="sticky top-0 z-20 bg-bg-secondary shadow-sm">
              <th
                class="sticky left-0 z-30 min-w-[40px] border-r border-border-primary bg-bg-secondary px-3 py-3 text-center text-[10px] font-bold tracking-wider text-text-muted uppercase"
              >
                #
              </th>
              {#each headers as header (header)}
                <th
                  class="min-w-[120px] px-4 py-3 text-[10px] font-bold tracking-wider whitespace-nowrap text-text-tertiary uppercase"
                >
                  {header}
                </th>
              {/each}
            </tr>
          </thead>
          <tbody class="divide-y divide-border-primary/30">
            {#each rows as row, i (i)}
              <tr class="group transition-colors hover:bg-accent/5">
                <td
                  class="sticky left-0 z-10 border-r border-border-primary bg-bg-primary px-3 py-2.5 text-center font-mono text-[9px] text-text-muted group-hover:bg-bg-secondary"
                >
                  {i + 1}
                </td>
                {#each headers as header (header)}
                  <td
                    class="max-w-[300px] overflow-hidden px-4 py-2.5 text-xs font-medium text-ellipsis whitespace-nowrap text-text-secondary"
                  >
                    {row[header] || '-'}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <CsvCardView {headers} {rows} />
      {/if}
    {:else}
      <div class="flex h-full flex-col items-center justify-center gap-2 opacity-50">
        <p class="text-xs font-bold tracking-widest text-text-muted uppercase">{m.git_csv_empty()}</p>
      </div>
    {/if}
  </div>
</div>

<style>
  .scrollbar-hide::-webkit-scrollbar {
    display: none;
  }
  .scrollbar-hide {
    -ms-overflow-style: none;
    scrollbar-width: none;
  }

  th.sticky.left-0,
  td.sticky.left-0 {
    box-shadow: 2px 0 4px rgba(0, 0, 0, 0.02);
  }
  :global(.dark) th.sticky.left-0,
  :global(.dark) td.sticky.left-0 {
    box-shadow: 2px 0 4px rgba(0, 0, 0, 0.2);
  }

  table {
    table-layout: auto;
  }
</style>

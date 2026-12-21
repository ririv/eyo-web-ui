<script lang="ts">
  import * as m from '../../../../paraglide/messages.js';
  import ToolDetailCard from '../../ToolDetailCard.svelte';
  import type { platformDetails } from './results.js';

  let { details }: { details: ReturnType<typeof platformDetails> } = $props();
</script>

<ToolDetailCard>
  {#if details.rows.length > 0}
    <dl class="grid min-w-0 grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 px-3 py-2.5 text-xs">
      {#each details.rows as row (row.label)}
        <dt class="text-text-muted">{row.label}</dt>
        <dd class="m-0 min-w-0 text-[color:var(--color-chat-event-detail)] [overflow-wrap:anywhere]">{row.value}</dd>
      {/each}
    </dl>
  {/if}
  {#each details.sections as section (section.label)}
    <section aria-label={section.label} class="min-w-0 px-3 py-2.5 text-xs">
      <div class="mb-1.5 text-text-muted">{section.label}</div>
      {#if section.type === 'text'}
        <div class="max-h-56 overflow-y-auto whitespace-pre-wrap text-[color:var(--color-chat-event-detail)] [overflow-wrap:anywhere]">{section.text}</div>
      {:else}
        <ul class="m-0 list-none space-y-1 p-0 text-[color:var(--color-chat-event-detail)]">
          {#each section.entries as entry, index (index)}
            <li class="flex min-w-0 flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
              <span class="min-w-0">{entry.text}</span>
              {#if entry.note}<span class="text-text-muted">{entry.note}</span>{/if}
            </li>
          {/each}
        </ul>
        {#if section.truncated}<p class="m-0 mt-1.5 text-text-muted">{m.msg_platform_tool_list_truncated()}</p>{/if}
      {/if}
    </section>
  {/each}
</ToolDetailCard>

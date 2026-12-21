<script lang="ts">
  import { Square } from '@lucide/svelte';
  import * as m from '../../paraglide/messages.js';

  let {
    onclick,
    label,
    class: className = 'grid size-7 shrink-0 place-items-center rounded-control text-text-muted hover:bg-surface-hover',
  }: { onclick: () => void; label?: string; class?: string } = $props();
</script>

<button
  type="button"
  class={className}
  {onclick}
  aria-label={m.chat_task_background_stop_title()}
  title={m.chat_task_background_stop_title()}
>
  <Square size={10} fill="currentColor" aria-hidden="true" />
  {#if label}<span>{label}</span>{/if}
</button>

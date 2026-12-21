<script lang="ts">
  import * as m from '../../paraglide/messages.js';
  let { remaining = 0 }: { remaining?: number } = $props();
</script>

{#if remaining > 0}
  <span class="ml-auto shrink-0 text-xs font-normal text-text-secondary" aria-live="polite">
    {m.chat_interaction_queue_remaining({ count: remaining })}
  </span>
{/if}

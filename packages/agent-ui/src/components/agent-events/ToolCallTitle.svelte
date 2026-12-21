<script lang="ts">
  import type { Snippet } from 'svelte';
  import { AGENT_EVENT_TITLE_TEXT_CLASS } from './styles.js';

  let {
    name,
    detail,
    trailing,
    title,
  }: {
    name: string;
    detail?: Snippet;
    trailing?: Snippet;
    title?: string;
  } = $props();
</script>

<span
  class="flex min-w-0 flex-1 items-baseline gap-1.5 {AGENT_EVENT_TITLE_TEXT_CLASS}"
  {title}
>
  <span class="shrink-0">{name}</span>
  {#if detail}
    <span class="shrink-0 text-[var(--color-chat-event-meta)]" aria-hidden="true">·</span>
    <span class="min-w-0">
      {@render detail()}
    </span>
  {/if}
  {@render trailing?.()}
</span>

<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    leading,
    trailing,
    children,
    onclick,
    ariaLabel,
  }: {
    leading: Snippet;
    trailing?: Snippet;
    children: Snippet;
    onclick?: () => void;
    ariaLabel?: string;
  } = $props();
</script>

{#snippet rowContent()}
  <span class="flex w-8 shrink-0 items-center justify-center text-text-secondary" aria-hidden="true">
    {@render leading()}
  </span>
  <span class="min-w-0 flex-1">{@render children()}</span>
{/snippet}

<div
  class="flex min-h-16 items-center rounded-list-row px-3 py-2 text-sm transition-colors duration-[var(--motion-fast)] hover:bg-surface-hover"
>
  {#if onclick}
    <button
      type="button"
      aria-label={ariaLabel}
      class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-control border-0 bg-transparent p-0 text-left text-inherit focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
      {onclick}
    >
      {@render rowContent()}
    </button>
  {:else}
    <div class="flex min-w-0 flex-1 items-center gap-3">
      {@render rowContent()}
    </div>
  {/if}

  {#if trailing}
    <div class="ml-2 flex shrink-0 items-center gap-1 text-text-muted">
      {@render trailing()}
    </div>
  {/if}
</div>

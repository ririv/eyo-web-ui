<script lang="ts">
  import type { Snippet } from 'svelte';

  let { title, leading, actions, feedback }: {
    title: string;
    leading?: Snippet;
    actions?: Snippet;
    feedback?: Snippet;
  } = $props();
</script>

<header class="min-w-0 space-y-2">
  <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
    <div class="flex min-w-0 flex-1 items-center gap-3">
      {#if leading}
        <div class="flex size-12 shrink-0 items-center justify-center text-text-secondary">{@render leading()}</div>
      {/if}
      <h1 class="min-w-0 break-words text-base font-semibold text-text-primary">{title}</h1>
    </div>
    {#if actions}
      <div class="ml-auto flex flex-wrap items-center justify-end gap-2">
        {@render actions()}
      </div>
    {/if}
  </div>
  {@render feedback?.()}
</header>

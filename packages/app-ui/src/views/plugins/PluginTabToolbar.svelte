<script lang="ts">
  import type { Snippet } from 'svelte';
  import SearchField from '$lib/components/controls/SearchField.svelte';

  let {
    value = $bindable(''),
    placeholder,
    actions,
  }: {
    value?: string;
    placeholder: string;
    actions?: Snippet;
  } = $props();
</script>

<div class="flex items-center gap-2">
  <div class="min-w-0 flex-1">
    <SearchField bind:value {placeholder} />
  </div>

  {#if actions}
    <div class="flex shrink-0 items-center gap-1">
      {@render actions()}
    </div>
  {/if}
</div>

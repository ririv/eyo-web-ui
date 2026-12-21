<script lang="ts">
  import type { Snippet } from 'svelte';
  import { observeComposerToolbarWidth } from './composerToolbarMotion';

  let { children, overlay }: { children: Snippet; overlay?: Snippet } = $props();
  let region = $state<HTMLDivElement>();
  let content = $state<HTMLDivElement>();

  $effect(() => {
    if (content && region) return observeComposerToolbarWidth(content, region);
  });
</script>

<div class="relative flex shrink-0 items-center">
  <div bind:this={region} class="flex min-w-0 shrink-0">
    <div bind:this={content} class="flex w-max shrink-0 items-center">{@render children()}</div>
  </div>
  {@render overlay?.()}
</div>

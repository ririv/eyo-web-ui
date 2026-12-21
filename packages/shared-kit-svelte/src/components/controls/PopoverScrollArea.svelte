<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    maxHeight = '352px',
    class: className = '',
    viewport = $bindable<HTMLDivElement>(),
  }: {
    children: Snippet;
    maxHeight?: string;
    class?: string;
    viewport?: HTMLDivElement;
  } = $props();
</script>

<div
  bind:this={viewport}
  class="popover-scroll-area overflow-y-auto {className}"
  style:min-height="min(64px, var(--popover-available-height, 64px))"
  style:max-height={`min(${maxHeight}, var(--popover-available-height, ${maxHeight}))`}
>
  {@render children()}
</div>

<style>
  .popover-scroll-area::-webkit-scrollbar {
    display: none;
  }

  .popover-scroll-area {
    -ms-overflow-style: none;
    scrollbar-width: none;
  }
</style>

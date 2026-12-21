<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { SplitPane, useMediaQuery } from '@ririv/shared-kit-svelte';
  import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';

  let {
    sidebar,
    content,
    desktopSidebarOpen = $bindable(true),
  }: {
    sidebar: Snippet;
    content: Snippet;
    desktopSidebarOpen?: boolean;
  } = $props();

  const DEFAULT_SIDEBAR_WIDTH = 256;
  const MIN_SIDEBAR_WIDTH = 220;
  const MAX_SIDEBAR_WIDTH = 420;
  const MAX_SIDEBAR_RATIO = 0.38;
  const COLLAPSED_SIDEBAR_WIDTH = 48;

  const isSplitLayout = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);

  let shellElement: HTMLDivElement | undefined = $state();
  let shellWidth = $state(0);
  let splitSidebarWidth = $state(DEFAULT_SIDEBAR_WIDTH);
  let expandedSidebarWidth = $state(DEFAULT_SIDEBAR_WIDTH);
  let maxSidebarWidth = $derived(
    Math.max(
      MIN_SIDEBAR_WIDTH,
      Math.min(
        MAX_SIDEBAR_WIDTH,
        Math.floor((shellWidth || MAX_SIDEBAR_WIDTH / MAX_SIDEBAR_RATIO) * MAX_SIDEBAR_RATIO),
      ),
    ),
  );

  onMount(() => {
    if (!shellElement) return;
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) shellWidth = entry.contentRect.width;
    });
    resizeObserver.observe(shellElement);
    return () => resizeObserver.disconnect();
  });

  function clampExpandedSidebarWidth(width: number) {
    return Math.max(MIN_SIDEBAR_WIDTH, Math.min(maxSidebarWidth, width));
  }

  $effect(() => {
    if (!desktopSidebarOpen || splitSidebarWidth < MIN_SIDEBAR_WIDTH) return;
    expandedSidebarWidth = clampExpandedSidebarWidth(splitSidebarWidth);
  });

  $effect(() => {
    expandedSidebarWidth = clampExpandedSidebarWidth(expandedSidebarWidth);
    splitSidebarWidth = desktopSidebarOpen ? expandedSidebarWidth : COLLAPSED_SIDEBAR_WIDTH;
  });
</script>

<div class="sidebar-split-shell h-full w-full min-w-0" bind:this={shellElement}>
  {#if isSplitLayout.matches}
    <SplitPane
      type="horizontal"
      sizeUnit="px"
      bind:initialSplit={splitSidebarWidth}
      minSize={desktopSidebarOpen ? MIN_SIDEBAR_WIDTH : COLLAPSED_SIDEBAR_WIDTH}
      maxSize={desktopSidebarOpen ? maxSidebarWidth : COLLAPSED_SIDEBAR_WIDTH}
      disabled={!desktopSidebarOpen}
      dividerColor="var(--color-border-subtle)"
    >
      {#snippet pane1()}
        <div class="flex h-full w-full min-w-0" style:--app-sidebar-open-width="100%">
          {@render sidebar()}
        </div>
      {/snippet}

      {#snippet pane2()}
        <div class="flex h-full w-full min-w-0">
          {@render content()}
        </div>
      {/snippet}
    </SplitPane>
  {:else}
    <div class="flex h-full w-full min-w-0">
      {@render sidebar()}
      {@render content()}
    </div>
  {/if}
</div>

<style>
  .sidebar-split-shell :global(.pane-1) {
    transition:
      width 300ms ease-in-out,
      flex-basis 300ms ease-in-out;
  }

  .sidebar-split-shell :global(.resizing .pane-1) {
    transition: none;
  }
</style>

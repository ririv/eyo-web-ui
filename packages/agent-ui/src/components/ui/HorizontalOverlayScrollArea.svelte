<script lang="ts">
  import type { ComponentProps, Snippet } from 'svelte';
  import { overflowFade } from '@ririv/shared-kit-svelte';
  import OverlayScrollbar from './OverlayScrollbar.svelte';

  let {
    label,
    mode = 'interactive',
    revealOnClick = false,
    fadeEdges = false,
    layout = 'block',
    class: className = '',
    contentClass = '',
    children,
  }: {
    label: string;
    mode?: ComponentProps<typeof OverlayScrollbar>['mode'];
    revealOnClick?: boolean;
    fadeEdges?: boolean;
    layout?: 'block' | 'inline';
    class?: string;
    contentClass?: string;
    children: Snippet;
  } = $props();

  const controlId = $props.id();
  const tag = $derived(layout === 'inline' ? 'span' : 'div');
  let container = $state<HTMLElement | null>(null);
  let content = $state<HTMLElement | null>(null);

  $effect(() => {
    if (!fadeEdges || !container || !content) return;
    return overflowFade(container, { axis: 'x', content }).destroy;
  });
</script>

<svelte:element this={tag} class="relative min-w-0 {layout === 'inline' ? 'inline-grid max-w-full items-baseline' : ''}">
  <svelte:element
    this={tag}
    bind:this={container}
    id={controlId}
    class="overlay-scrollbar-target min-w-0 overflow-x-auto {className}"
  >
    <svelte:element this={tag} bind:this={content} class={contentClass}>
      {@render children()}
    </svelte:element>
  </svelte:element>
  <OverlayScrollbar {container} {content} controls={controlId} {label} {mode} {revealOnClick} orientation="horizontal" />
</svelte:element>

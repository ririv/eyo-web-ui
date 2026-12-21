<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { ChevronDown } from '@lucide/svelte';
  import { IconButton, overflowFade } from '@ririv/shared-kit-svelte';
  import * as m from '../../paraglide/messages.js';
  import OverlayScrollbar from '../ui/OverlayScrollbar.svelte';
  import type { TurnArtifact } from './turnArtifacts.js';

  let {
    artifacts,
  }: {
    artifacts: TurnArtifact[];
  } = $props();

  let expanded = $state(false);
  let overflowing = $state(false);
  let trackAnimating = $state(false);
  let trackElement = $state<HTMLUListElement | null>(null);
  const trackControlId = $props.id();
  const expandAnimationMs = 150;
  let expandAnimation: Animation | null = null;

  function fileName(path: string) {
    return path.split('/').pop() || path;
  }

  async function toggleExpanded() {
    const startHeight = trackElement?.getBoundingClientRect().height;
    expanded = !expanded;
    if (expanded && trackElement) {
      trackElement.scrollLeft = 0;
    }

    await tick();
    if (!trackElement || startHeight === undefined) return;

    const endHeight = trackElement.getBoundingClientRect().height;
    expandAnimation?.cancel();
    trackAnimating = true;
    expandAnimation = trackElement.animate(
      [{ height: `${startHeight}px` }, { height: `${endHeight}px` }],
      {
        duration: expandAnimationMs,
        easing: 'cubic-bezier(0.33, 1, 0.68, 1)',
      },
    );
    expandAnimation.onfinish = () => {
      trackAnimating = false;
      expandAnimation = null;
    };
    expandAnimation.oncancel = () => {
      trackAnimating = false;
    };
  }

  onMount(() => {
    return () => {
      expandAnimation?.cancel();
    };
  });
</script>

<section
  class="chat-agent-turn-footer-artifacts selectable-content flex w-full min-w-0 items-start text-[14px] text-text-tertiary"
  aria-label={m.chat_turn_artifacts()}
>
  <div class="chat-agent-turn-footer-artifacts-label mr-1.5 flex shrink-0 items-center">
    {m.chat_turn_artifacts()}
  </div>
  <div class="relative min-w-0 flex-1">
    <ul
      bind:this={trackElement}
      use:overflowFade={{
        disabled: expanded,
        onOverflowChange: (next) => (overflowing = next),
      }}
      id={trackControlId}
      class="artifact-track flex w-full gap-1.5 {trackAnimating
        ? 'artifact-track-animating'
        : ''} {expanded ? 'flex-wrap overflow-x-visible' : 'flex-nowrap overflow-x-auto'}"
    >
      {#each artifacts as artifact (artifact.path)}
        <li
          class="chat-agent-turn-footer-artifact flex max-w-full shrink-0 items-center rounded-control bg-surface-active px-2.5 text-xs"
          title={artifact.path}
        >
          <span class="block max-w-48 truncate font-mono">{fileName(artifact.path)}</span>
        </li>
      {/each}
    </ul>
    <OverlayScrollbar
      container={trackElement}
      controls={trackControlId}
      label={m.scrollbar_artifacts()}
      orientation="horizontal"
      mode="indicator"
    />
  </div>
  {#if overflowing || expanded}
    <IconButton
      size="sm"
      class="mt-1 !h-[14px] !w-[14px] !text-text-tertiary hover:!bg-transparent hover:!text-text-secondary"
      title={expanded ? m.chat_turn_artifacts_collapse() : m.chat_turn_artifacts_expand()}
      ariaExpanded={expanded}
      onclick={toggleExpanded}
    >
      <ChevronDown
        size={14}
        class="transition-transform ease-out {expanded ? 'rotate-180' : ''}"
        style={`transition-duration: ${expandAnimationMs}ms`}
      />
    </IconButton>
  {/if}
</section>

<style>
  .artifact-track {
    scrollbar-width: none;
  }

  .artifact-track-animating {
    overflow-y: clip;
  }

  .artifact-track::-webkit-scrollbar {
    display: none;
  }
</style>

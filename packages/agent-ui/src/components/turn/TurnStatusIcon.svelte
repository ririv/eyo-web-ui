<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { cubicInOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import { AGENT_EVENT_ICON_SIZE } from '../agent-events/styles.js';
  import { createTurnStatusIconMorph, processingBars, wifiArcs, wifiDot } from './turnStatusIconMorph.js';

  let { phase }: { phase: 'processing' | 'retrying' } = $props();
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const target = $derived(phase === 'retrying' ? 1 : 0);
  const progress = new Tween(untrack(() => target), { duration: 350, easing: cubicInOut });
  const morphing = $derived(!reduceMotion.matches && progress.current !== target);
  let interpolate: ReturnType<typeof createTurnStatusIconMorph> | undefined;

  $effect(() => {
    const next = target;
    if (reduceMotion.matches) void progress.set(next, { duration: 0 });
    else if (untrack(() => progress.target) !== next) void progress.set(next);
  });
  onDestroy(() => {
    if (progress.current !== progress.target) void progress.set(progress.target, { duration: 0 });
  });

  function pathAt(value: number) {
    interpolate ??= createTurnStatusIconMorph();
    return interpolate(value);
  }
</script>

<svg
  class="turn-status-icon"
  class:retry-wifi-icon={!morphing && phase === 'retrying'}
  class:processing-icon={!morphing && phase === 'processing'}
  width={AGENT_EVENT_ICON_SIZE}
  height={AGENT_EVENT_ICON_SIZE}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2.8"
  stroke-linecap="round"
  aria-hidden="true"
>
  {#if morphing}
    <path class="status-morph-path" d={pathAt(progress.current)} />
  {:else if phase === 'retrying'}
    <path d={wifiDot} />
    {#each wifiArcs as arc (arc.path)}
      <path class="signal-arc" style:--arc-attack={arc.attack} style:--arc-release={arc.release} d={arc.path} />
    {/each}
  {:else}
    {#each processingBars as bar, index (bar)}
      <path class="processing-bar" style:--bar-delay={`${index * 145}ms`} d={bar} />
    {/each}
  {/if}
</svg>

<style>
  @property --chat-retry-phase {
    syntax: '<number>';
    inherits: true;
    initial-value: 0;
  }

  :global(.chat-turn-retry-cycle) {
    --chat-retry-band-start: 0.25;
  }

  .signal-arc {
    /* Wi-Fi 弧线与重连文字沿用同一个周期，弧线不经过文字的遮罩。 */
    --arc-dim: min(
      clamp(0, (var(--chat-retry-phase) - var(--chat-retry-band-start)) * var(--arc-attack), 1),
      clamp(0, (var(--arc-release) - var(--chat-retry-phase)) * 9, 1)
    );
    opacity: calc(1 - 0.72 * var(--arc-dim));
  }

  @media (prefers-reduced-motion: no-preference) {
    :global(.chat-turn-retry-cycle) {
      animation: retry-cycle 2.4s linear infinite;
    }

    .processing-bar {
      transform-box: fill-box;
      transform-origin: center;
      animation: processing-bar 1.2s ease-in-out var(--bar-delay) infinite both;
    }
  }

  @keyframes retry-cycle {
    from { --chat-retry-phase: 0; }
    to { --chat-retry-phase: 1; }
  }

  @keyframes processing-bar {
    0%, 100% { transform: scaleY(0.72); }
    28% { transform: translateY(-1px) scaleY(1.22); }
    58% { transform: translateY(0.6px) scaleY(0.86); }
  }
</style>

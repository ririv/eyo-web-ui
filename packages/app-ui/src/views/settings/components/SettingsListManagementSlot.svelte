<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { slide } from 'svelte/transition';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';

  let { shown, children } = $props<{ shown: boolean; children: Snippet }>();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
</script>

<span class="contents" inert={!shown}>
  {#if shown}
    <span
      class="shrink-0 items-center overflow-clip"
      style:display="flex"
      transition:slide={{ axis: 'x', duration: reducedMotion.matches ? 0 : 150, easing: cubicOut }}
    >
      {@render children()}
    </span>
  {/if}
</span>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import { tabContentEnter, type TabContentDirection } from '$lib/navigation/tabContentMotion';
  import { motionDurationMs } from '$lib/navigation/viewTransition';

  let { label, children, direction = 'none' }: {
    label: string; children: Snippet; direction?: TabContentDirection;
  } = $props();

  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  function enter(node: Element) {
    return tabContentEnter(direction, reduceMotion.matches ? 0 : motionDurationMs('--motion-normal', 180, node));
  }
</script>

<div class="min-w-0 overflow-x-clip">
  <section aria-label={label} class="space-y-1" in:enter|global>
    {@render children()}
  </section>
</div>

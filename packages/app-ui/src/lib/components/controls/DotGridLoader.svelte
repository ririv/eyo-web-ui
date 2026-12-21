<script lang="ts">
  import { onMount } from 'svelte';

  /**
   * 3x3 圆点矩阵生成中动画，对齐 assistant-ui generation-loader：
   * 120ms 步进，沿 9 个格子移动的 3 点条带（0, 4, 5 -> 1, 5, 6 -> ...）。
   */
  let {
    class: className = '',
  }: {
    class?: string;
  } = $props();

  const DOT_COUNT = 9;
  const TICK_MS = 220;
  const BAND_OFFSETS = new Set([0, 4, 5]);

  let tick = $state(0);

  function isLit(index: number, currentTick: number): boolean {
    const pos = (((index - currentTick) % DOT_COUNT) + DOT_COUNT) % DOT_COUNT;
    return BAND_OFFSETS.has(pos);
  }

  onMount(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      tick = (tick + 1) % DOT_COUNT;
    }, TICK_MS);
    return () => window.clearInterval(timer);
  });
</script>

<span
  aria-hidden="true"
  class="inline-grid grid-cols-3 gap-[2.5px] text-text-secondary {className}"
>
  {#each Array(DOT_COUNT) as _, index (index)}
    <span
      class="dot-grid-cell size-[3.5px] rounded-full bg-current transition-opacity duration-300 motion-reduce:transition-none {isLit(
        index,
        tick,
      )
        ? 'opacity-90'
        : 'opacity-15'}"
    ></span>
  {/each}
</span>

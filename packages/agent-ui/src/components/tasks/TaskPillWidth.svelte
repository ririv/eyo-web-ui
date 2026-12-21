<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    class: className = '',
    duration,
  }: {
    children: Snippet;
    class?: string;
    duration: number;
  } = $props();

  let contentRect = $state<DOMRectReadOnly>();
</script>

<span
  class="task-pill-width block w-max overflow-hidden {className}"
  style:width={duration > 0 && contentRect ? `${contentRect.width}px` : undefined}
  style:transition-duration={`${duration}ms`}
>
  <!-- 内层始终以完整宽度排版，测量不受外层动画影响。 -->
  <span class="block w-max" bind:contentRect>{@render children()}</span>
</span>

<style>
  .task-pill-width {
    transition-property: width;
    /* 与任务胶囊的 cubicOut 展开曲线一致。 */
    transition-timing-function: cubic-bezier(0.333333, 1, 0.666667, 1);
  }
</style>

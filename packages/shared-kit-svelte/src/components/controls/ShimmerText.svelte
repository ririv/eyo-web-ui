<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    class: className = '',
  }: {
    children: Snippet;
    class?: string;
  } = $props();
</script>

<span class="shimmer-text {className}">
  {@render children()}
</span>

<style>
  /*
   * 纯文字流光：参考 assistant-ui 的 tw-shimmer，用渐变裁切文字，亮带经过处改变文字颜色。
   * 倾斜、恒速与停顿的做法与 ShimmerSurface 一致：渐变按固定像素宽度平铺并整格平移。
   * 只能作用于文字；需要同时覆盖图标时使用 ShimmerSurface。
   */
  .shimmer-text {
    --shimmer-angle: 105deg;
    --shimmer-tile: 520px;
    --_shimmer-base: currentColor;
    /* 浅色下亮带让文字变淡，深色下让文字变亮。 */
    --_shimmer-highlight: color-mix(in oklab, currentColor 20%, transparent);

    animation: shimmer-text 2.4s linear infinite;
    background-image: linear-gradient(
      var(--shimmer-angle),
      var(--_shimmer-base) 0%,
      var(--_shimmer-base) calc(50% - 64px),
      color-mix(in oklab, var(--_shimmer-highlight) 14.6%, var(--_shimmer-base)) calc(50% - 48px),
      color-mix(in oklab, var(--_shimmer-highlight) 50%, var(--_shimmer-base)) calc(50% - 32px),
      color-mix(in oklab, var(--_shimmer-highlight) 85.4%, var(--_shimmer-base)) calc(50% - 16px),
      var(--_shimmer-highlight) 50%,
      color-mix(in oklab, var(--_shimmer-highlight) 85.4%, var(--_shimmer-base)) calc(50% + 16px),
      color-mix(in oklab, var(--_shimmer-highlight) 50%, var(--_shimmer-base)) calc(50% + 32px),
      color-mix(in oklab, var(--_shimmer-highlight) 14.6%, var(--_shimmer-base)) calc(50% + 48px),
      var(--_shimmer-base) calc(50% + 64px),
      var(--_shimmer-base) 100%
    );
    background-position: calc(var(--shimmer-tile) * -1) 0;
    background-repeat: repeat-x;
    background-size: var(--shimmer-tile) 100%;
    background-clip: text;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }

  :global(.dark) .shimmer-text {
    --_shimmer-highlight: color-mix(in oklab, currentColor 40%, white);
  }

  @keyframes shimmer-text {
    to {
      background-position: 0 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .shimmer-text {
      animation: none;
      background-image: none;
      -webkit-text-fill-color: currentColor;
    }
  }
</style>

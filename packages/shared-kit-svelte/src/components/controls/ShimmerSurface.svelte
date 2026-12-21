<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    class: className = '',
    active = true,
  }: {
    children: Snippet;
    class?: string;
    active?: boolean;
  } = $props();
</script>

<div class={className} class:shimmer-surface={active}>
  {@render children()}
</div>

<style>
  /*
   * 遮罩流光：亮带经过处内容变淡，可同时作用于图标与文字。
   * 遮罩按固定像素宽度横向平铺并整格平移，因此亮带以恒定像素速度移动，
   * 与内容宽度无关；每格中亮带以外的不透明区域即两次扫光之间的停顿。
   */
  .shimmer-surface {
    --shimmer-angle: 105deg;
    --shimmer-tile: 520px;
    /* 亮带半宽 64px，按余弦曲线从不透明过渡到 35%，边缘柔和不生硬。 */
    --shimmer-mask: linear-gradient(
      var(--shimmer-angle),
      rgb(0 0 0) 0%,
      rgb(0 0 0 / 1) calc(50% - 64px),
      rgb(0 0 0 / 0.905) calc(50% - 48px),
      rgb(0 0 0 / 0.675) calc(50% - 32px),
      rgb(0 0 0 / 0.445) calc(50% - 16px),
      rgb(0 0 0 / 0.35) 50%,
      rgb(0 0 0 / 0.445) calc(50% + 16px),
      rgb(0 0 0 / 0.675) calc(50% + 32px),
      rgb(0 0 0 / 0.905) calc(50% + 48px),
      rgb(0 0 0 / 1) calc(50% + 64px),
      rgb(0 0 0) 100%
    );

    animation: shimmer-surface 2.4s linear infinite;
    mask-image: var(--shimmer-mask);
    mask-position: calc(var(--shimmer-tile) * -1) 0;
    mask-repeat: repeat-x;
    mask-size: var(--shimmer-tile) 100%;
    -webkit-mask-image: var(--shimmer-mask);
    -webkit-mask-position: calc(var(--shimmer-tile) * -1) 0;
    -webkit-mask-repeat: repeat-x;
    -webkit-mask-size: var(--shimmer-tile) 100%;
  }

  @keyframes shimmer-surface {
    to {
      mask-position: 0 0;
      -webkit-mask-position: 0 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .shimmer-surface {
      animation: none;
      mask-image: none;
      -webkit-mask-image: none;
    }
  }
</style>

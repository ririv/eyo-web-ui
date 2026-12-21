<script lang="ts">
  import { onDestroy, tick, untrack, type Snippet } from 'svelte';
  import { overflowFade } from '@ririv/shared-kit-svelte';
  import OverlayScrollbar from '../ui/OverlayScrollbar.svelte';

  let {
    children,
    label,
    maxLines = 8,
    fadeEdges = false,
    streamedText,
  }: { children: Snippet; label: string; maxLines?: number; fadeEdges?: boolean; streamedText?: string } = $props();

  let viewport = $state<HTMLDivElement>();
  const viewportId = $props.id();
  let content = $state<HTMLDivElement>();
  let viewportHeight = $state(0);
  let contentHeight = $state(0);
  let growthTarget = $state<number>();
  const hasOverflow = $derived(contentHeight > (growthTarget ?? viewportHeight) + 1);

  $effect(() => {
    if (!fadeEdges || !viewport || !content) return;
    return overflowFade(viewport, { axis: 'y', content }).destroy;
  });

  let previousText = untrack(() => streamedText);
  let growth: Animation | undefined;

  function stopGrowth() {
    growth?.cancel();
    growth = undefined;
    growthTarget = undefined;
  }

  $effect.pre(() => {
    const previous = previousText;
    const next = streamedText;
    previousText = next;
    const node = viewport;
    const inner = content;
    if (!node || !inner || next === undefined || previous === undefined || next === previous) {
      return;
    }
    if (
      !next.startsWith(previous) ||
      node.closest('[inert]') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      stopGrowth();
      return;
    }

    // DOM 更新前读正在显示的高度；连续追加时从当前动画帧继续。
    const from = node.clientHeight;
    let pending = true;
    void tick().then(() => {
      if (!pending) return;
      const maxHeight = Number.parseFloat(getComputedStyle(node).maxBlockSize);
      const to = Math.min(inner.clientHeight, maxHeight);
      // 一行尚未换行或已经触及滚动上限时，不重启动画。
      if (to === growthTarget) return;
      stopGrowth();
      if (!(to > from)) return;
      growthTarget = to;
      const nextGrowth = node.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: 160,
        easing: 'ease-out',
      });
      growth = nextGrowth;
      nextGrowth.onfinish = () => {
        if (growth !== nextGrowth) return;
        growth = undefined;
        growthTarget = undefined;
      };
    });
    return () => {
      pending = false;
    };
  });

  onDestroy(stopGrowth);
</script>

<!-- 按实际排版判断是否需要单独滚动，短内容不多占一个键盘焦点。 -->
<div class="relative min-w-0">
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    id={viewportId}
    class="tool-detail-scroll overlay-scrollbar-target"
    class:is-scrollable={hasOverflow}
    class:is-growing={growthTarget !== undefined}
    style:--tool-detail-lines={maxLines}
    bind:this={viewport}
    bind:clientHeight={viewportHeight}
    role="region"
    aria-label={label}
    tabindex={hasOverflow ? 0 : undefined}
    data-tool-detail-scroll={hasOverflow ? 'overflow' : ''}
  >
    <div bind:this={content} bind:clientHeight={contentHeight}>
      {@render children()}
    </div>
  </div>
  <OverlayScrollbar container={viewport} {content} controls={viewportId} {label} mode="indicator" />
</div>

<style>
  .tool-detail-scroll {
    line-height: 1.25rem;
    max-block-size: calc(var(--tool-detail-lines) * 1lh);
    overflow-y: auto;
  }
  .tool-detail-scroll.is-scrollable {
    overscroll-behavior-y: contain;
  }
  .tool-detail-scroll.is-growing:not(.is-scrollable) {
    overflow-y: clip;
  }
</style>

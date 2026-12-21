<script lang="ts">
  import type { Snippet } from 'svelte';
  import { overflowFade } from '@ririv/shared-kit-svelte';

  let {
    children,
    label,
    followBottom: follow = false,
    anchor,
  }: {
    children: Snippet;
    label: string;
    /** 内容增长时贴底跟随（如流式输出）；读者往上翻后不再抢滚动位置。 */
    followBottom?: boolean;
    /** 停靠时要留在框上方的祖先（如所在事件行的标题），用 closest 选择器指定。 */
    anchor?: string;
  } = $props();

  let viewport = $state<HTMLDivElement>();
  let content = $state<HTMLDivElement>();
  let viewportHeight = $state(0);
  let contentHeight = $state(0);
  const hasOverflow = $derived(contentHeight > viewportHeight + 1);
  let atBottom = true;

  function syncAtBottom() {
    if (!viewport) return;
    atBottom = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop <= 4;
  }

  // 框顶到锚点顶部的距离：停靠时锚点停在正文顶部留白处，框高扣掉这段。
  let anchorOffset = $state(0);
  $effect(() => {
    const element = viewport;
    const anchorElement = anchor ? element?.closest<HTMLElement>(anchor) : null;
    if (!element || !anchorElement) {
      anchorOffset = 0;
      return;
    }
    const measure = () => {
      anchorOffset = Math.max(0, element.getBoundingClientRect().top - anchorElement.getBoundingClientRect().top);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(anchorElement);
    return () => observer.disconnect();
  });

  $effect(() => {
    void contentHeight;
    void viewportHeight;
    if (follow && atBottom && viewport) viewport.scrollTop = viewport.scrollHeight;
    syncAtBottom();
  });
</script>

<!-- 不是独立滚动区：框本身不接收滚轮和触摸，只由外层滚动分配位移（见 nestedScroll）。
     正文滚到锚点贴顶后才推进框内内容，滚到底立即交还正文；外层滚动条把这段位移计入同一条滑块。 -->
<div
  class="nested-scroll-area overlay-scrollbar-target min-w-0"
  bind:this={viewport}
  bind:clientHeight={viewportHeight}
  onscroll={syncAtBottom}
  use:overflowFade={{ axis: 'y', content }}
  role="region"
  aria-label={label}
  data-nested-scroll={hasOverflow ? '' : undefined}
  style:--nested-scroll-anchor-offset="{anchorOffset}px"
>
  <div bind:this={content} bind:clientHeight={contentHeight}>
    {@render children()}
  </div>
</div>

<style>
  .nested-scroll-area {
    /* 停靠时框底恰好位于输入栏上方，滚动不改变布局高度。 */
    max-block-size: max(8rem, calc(var(--chat-reading-block-size, 100svh) - var(--nested-scroll-anchor-offset)));
    /* hidden 仍允许脚本写 scrollTop，但用户手势不会直接滚动这个框。 */
    overflow-y: hidden;
    /* 停靠位置让锚点贴在正文顶部留白处，而不是框顶。 */
    scroll-margin-top: var(--nested-scroll-anchor-offset);
  }
</style>

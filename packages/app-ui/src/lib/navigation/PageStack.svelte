<script lang="ts" generics="Page extends PageStackEntry">
  import { untrack, type Snippet } from 'svelte';
  import type { LayoutMode } from '$lib/viewport/layoutMode';
  import { pageStackDirection, type PageStackEntry } from './pageStack';
  import { viewPageEnter, viewPageLeave, type NavDirection, type NavigationAnimation } from './viewTransition';
  import { useBackSwipeLayers } from './backSwipePresentation.svelte';

  let {
    page,
    backPage,
    layout,
    animation = 'app',
    class: className,
    children,
  }: {
    page: Page;
    backPage?: Page;
    layout: LayoutMode;
    animation?: NavigationAnimation;
    class?: string;
    children: Snippet<[Page]>;
  } = $props();

  let direction = $state<NavDirection>('none');
  let previous = untrack(readPosition);
  let stack = $state<HTMLDivElement>();
  const backSwipe = useBackSwipeLayers(() => stack, () =>
    layout === 'stacked' && backPage !== undefined && pageStackDirection(page, backPage) === 'backward',
  );
  const preview = $derived(backSwipe.visible && backPage?.key !== page.key ? backPage : undefined);
  const motion = $derived({ direction, layout, animation: backSwipe.active ? 'interactive' as const : animation });

  function readPosition() {
    return { entry: { key: page.key, depth: page.depth, branch: page.branch }, layout };
  }

  $effect.pre(() => {
    const next = readPosition();
    direction = next.layout === previous.layout ? pageStackDirection(previous.entry, next.entry) : 'none';
    previous = next;
  });
</script>

<!-- 背景由容器绘制；按键保留离场页的数据，直到裁切和位移动画结束。 -->
<div bind:this={stack} class={['relative isolate flex min-h-0 min-w-0 flex-1 overflow-hidden', className]}>
  {#each preview ? [preview, page] : [page] as entry (entry.key)}
    {@const behind = entry.key === preview?.key}
    <div
      data-page-stack-entry={entry.key}
      data-back-swipe-layer={behind ? 'back' : preview ? 'front' : undefined}
      inert={behind}
      class="relative flex min-h-0 w-full min-w-0 flex-1 flex-col"
      in:viewPageEnter={motion}
      out:viewPageLeave={motion}
    >
      <div class="contents" data-back-swipe-content={behind ? '' : undefined}>
        {@render children(entry)}
      </div>
    </div>
  {/each}
</div>

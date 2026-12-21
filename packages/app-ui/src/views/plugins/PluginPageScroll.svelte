<script lang="ts">
  import type { Snippet } from 'svelte';
  import { OverlayScrollbar } from '@ririv/agent-ui';
  import {
    APP_PAGE_CONTENT_INLINE_CLASS,
    APP_PAGE_CONTENT_WIDTH_CLASS,
    type AppPageContentWidth,
  } from '$lib/styles/appControls';
  import { providePluginPageFloating } from './pluginPageFloating';

  let {
    label,
    width,
    top,
    children,
  }: {
    label: string;
    width: AppPageContentWidth;
    top?: Snippet;
    children: Snippet;
  } = $props();
  const id = $props.id();
  let container = $state<HTMLElement>();
  let content = $state<HTMLElement>();
  // 用 raw：$state 会把对象包成代理，清理时 `floating === entry` 永远不成立，切换标签后浮层残留。
  let floating = $state.raw<{ content: Snippet }>();

  providePluginPageFloating({
    get scroller() { return container; },
    show(snippet) {
      const entry = { content: snippet };
      floating = entry;
      return () => { if (floating === entry) floating = undefined; };
    },
  });
</script>

{#if top}
  <!-- 操作区在滚动容器外，不需要粘性背景，也不会盖住正在编辑的内容。 -->
  <div class="shrink-0 pt-4 pb-3 md:pt-5 {APP_PAGE_CONTENT_INLINE_CLASS}">
    <div class="mx-auto {APP_PAGE_CONTENT_WIDTH_CLASS[width]}">
      {@render top()}
    </div>
  </div>
{/if}
<div class="relative flex min-h-0 flex-1 flex-col">
  <div
    {id}
    bind:this={container}
    class="overlay-scrollbar-target min-h-0 flex-1 overflow-y-auto {floating ? 'pb-[calc(5.5rem+var(--app-safe-area-bottom))]' : 'pb-10'} {top ? '' : 'pt-4 md:pt-5'} {APP_PAGE_CONTENT_INLINE_CLASS}"
  >
    <div bind:this={content} class="mx-auto {APP_PAGE_CONTENT_WIDTH_CLASS[width]}">
      <div class="min-w-0">
        {@render children()}
      </div>
    </div>
  </div>
  {#if floating}
    <!-- 固定在页面右下角，不随列表长度和滚动回弹移动。 -->
    <div class="pointer-events-none absolute right-0 bottom-[calc(1rem+var(--app-safe-area-bottom))] z-10 {APP_PAGE_CONTENT_INLINE_CLASS}">
      {@render floating.content()}
    </div>
  {/if}
</div>
<OverlayScrollbar {container} {content} controls={id} {label} />

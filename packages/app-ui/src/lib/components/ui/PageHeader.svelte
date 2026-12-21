<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ChevronLeft } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { LayoutMode } from '$lib/viewport/layoutMode';
  import {
    APP_HEADER_ROW_CLASS,
    APP_HEADER_WITH_SAFE_AREA_CLASS,
    APP_PAGE_BACK_CONTROL_CLASS,
    APP_PAGE_CONTENT_INLINE_CLASS,
    APP_PAGE_CONTENT_WIDTH_CLASS,
    type AppPageContentWidth,
  } from '$lib/styles/appControls';

  let {
    layout,
    topEdge,
    onBack,
    content,
    actions,
    splitWidth = 'full',
    splitAlignment = 'start',
  }: {
    layout: LayoutMode;
    /** 双栏既可能贴屏也可能在浮窗里，由容器指定是否需要避让状态栏。 */
    topEdge: 'screen' | 'panel';
    onBack?: () => void;
    content: Snippet;
    actions?: Snippet;
    /** 单栏始终贴齐窗口；双栏可选择跟随正文容器。 */
    splitWidth?: 'full' | AppPageContentWidth;
    splitAlignment?: 'start' | 'center';
  } = $props();

  const split = $derived(layout === 'split');
  const rowClass = $derived(topEdge === 'screen' ? APP_HEADER_WITH_SAFE_AREA_CLASS : APP_HEADER_ROW_CLASS);
  const contentWidth = $derived(split && splitWidth !== 'full' ? APP_PAGE_CONTENT_WIDTH_CLASS[splitWidth] : null);
  const horizontalClass = $derived(contentWidth ? APP_PAGE_CONTENT_INLINE_CLASS : 'px-3');
  const innerClass = $derived(contentWidth ? `mx-auto ${contentWidth}` : '');
</script>

<!-- 普通页面标题栏是透明布局层，不建立区别于页面正文的独立材质。 -->
<header
  class="z-40 box-border flex w-full shrink-0 items-center bg-transparent {horizontalClass} {rowClass}"
>
  <div class="relative flex w-full items-center gap-2 {innerClass}">
    {#if onBack}
      <button
        type="button"
        class="{split ? '-ml-2' : '-ml-1'} {APP_PAGE_BACK_CONTROL_CLASS}"
        onclick={onBack}
        title={m.common_back()}
      >
        <ChevronLeft size={24} />
      </button>
    {/if}
    <div
      class={!split
        ? 'pointer-events-none absolute inset-x-12 truncate text-center'
        : splitAlignment === 'center'
          ? 'pointer-events-none absolute inset-x-12 flex justify-center'
          : 'min-w-0 truncate'}
    >
      {#if split && splitAlignment === 'center'}
        <div class="pointer-events-auto min-w-0 truncate text-center">
          {@render content()}
        </div>
      {:else}
        {@render content()}
      {/if}
    </div>
    {#if actions}
      <div class="ml-auto flex shrink-0 items-center gap-1">
        {@render actions()}
      </div>
    {/if}
  </div>
</header>

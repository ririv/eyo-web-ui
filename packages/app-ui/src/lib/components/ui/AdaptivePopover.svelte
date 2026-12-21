<script lang="ts" module>
  /**
   * 浮层的呈现方式。
   * - adaptive：宽屏用锚定悬浮框，窄屏用底部抽屉。
   * - popover：始终用悬浮框，适合窄屏上选项很少的菜单。
   * - sheet：始终用底部抽屉，适合没有可锚定触发器的场景（例如原生编辑器宿主）。
   */
  export type AdaptivePopoverPresentation = 'adaptive' | 'popover' | 'sheet';

  /** 实际渲染出的形态，供内容区决定标题位置和关闭行为。 */
  export type AdaptivePopoverForm = 'popover' | 'sheet';
  export type CloseThen = (action: () => void) => void;
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Popover, useMediaQuery } from '@ririv/shared-kit-svelte';
  import BottomSheet, { type BottomSheetScrollMemory } from './BottomSheet.svelte';
  import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';

  let {
    isOpen,
    label,
    onClose,
    presentation = 'adaptive',
    side = 'top',
    align = 'center',
    exclude = [],
    portalAnchor,
    fitScrollArea = false,
    popoverClass = '',
    sheetActions,
    sheetFixedContent,
    sheetInitialFocus,
    sheetScrollMemory,
    sheetScrollBasis,
    sheetScrollViewport = $bindable<HTMLDivElement>(),
    children,
  }: {
    isOpen: boolean;
    /** 抽屉的无障碍名称。 */
    label: string;
    onClose: () => void;
    presentation?: AdaptivePopoverPresentation;
    side?: 'top' | 'right' | 'bottom' | 'left';
    /** 悬浮框的对齐方式，默认居中，含义同 Popover。 */
    align?: 'start' | 'center' | 'end';
    /** 悬浮框点击外部关闭时排除的元素，通常是触发按钮。 */
    exclude?: Array<HTMLElement | undefined>;
    portalAnchor?: HTMLElement;
    fitScrollArea?: boolean;
    popoverClass?: string;
    /** 抽屉标题右侧的附加内容；悬浮框的标题由内容自行渲染。 */
    sheetActions?: Snippet<[CloseThen]>;
    /** 仅在抽屉中显示，位于标题下、滚动区域外。 */
    sheetFixedContent?: Snippet;
    sheetInitialFocus?: 'auto' | 'close';
    sheetScrollMemory?: BottomSheetScrollMemory;
    sheetScrollBasis?: number;
    sheetScrollViewport?: HTMLDivElement;
    children: Snippet<[AdaptivePopoverForm, CloseThen]>;
  } = $props();

  const isWideViewport = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);

  const form = $derived<AdaptivePopoverForm>(
    presentation === 'adaptive' ? (isWideViewport.matches ? 'popover' : 'sheet') : presentation,
  );

  // 切换页面会卸载抽屉。等面板退场再执行，重新打开则取消上次的操作。
  let pendingAction: (() => void) | undefined;
  const closeThen: CloseThen = (action) => {
    if (!isOpen || pendingAction) return;
    if (form === 'sheet') pendingAction = action;
    onClose();
    if (form === 'popover') action();
  };

  function finishClose() {
    const action = pendingAction;
    pendingAction = undefined;
    if (!isOpen) action?.();
  }

  $effect(() => {
    if (isOpen) pendingAction = undefined;
    // 退场途中切到宽屏时，原抽屉已卸载，不再有退场事件。
    else if (form === 'popover') finishClose();
  });
</script>

{#snippet actions()}
  {@render sheetActions?.(closeThen)}
{/snippet}

{#if form === 'sheet'}
  <BottomSheet {isOpen} {label} {onClose} onAfterClose={finishClose} actions={sheetActions && actions} fixedContent={sheetFixedContent}
    initialFocus={sheetInitialFocus} scrollMemory={sheetScrollMemory} scrollBasis={sheetScrollBasis}
    bind:scrollViewport={sheetScrollViewport} panelClass="app-sheet-list">
    {@render children('sheet', closeThen)}
  </BottomSheet>
{:else}
  <Popover
    {isOpen}
    {side}
    {align}
    radius="menu"
    {exclude}
    {portalAnchor}
    {fitScrollArea}
    {onClose}
    class="app-popover-list {popoverClass}"
  >
    {@render children('popover', closeThen)}
  </Popover>
{/if}

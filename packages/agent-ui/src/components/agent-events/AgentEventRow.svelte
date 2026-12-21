<script lang="ts">
  import { ShimmerSurface } from '@ririv/shared-kit-svelte';
  import { drag, touchUnavailableFeedback } from '@ririv/shared-kit';
  import type { Snippet } from 'svelte';
  import { ChevronRight } from '@lucide/svelte';
  import type { GuardianReviewItem } from '../../model/index.js';
  import CollapsibleContent from '../conversation/CollapsibleContent.svelte';
  import AgentEventFailureBadge from './attachments/AgentEventFailureBadge.svelte';
  import AgentEventStoppedBadge from './attachments/AgentEventStoppedBadge.svelte';
  import GuardianReviewBadge from './attachments/GuardianReviewBadge.svelte';
  import IconLabelRow from './IconLabelRow.svelte';
  import ToolArgumentsControl from './tool-arguments/ToolArgumentsControl.svelte';
  import type { RawToolArguments } from './tool-arguments/arguments.js';
  import { createToolArgumentsTouchReveal } from './tool-arguments/touchReveal.svelte.js';
  import { touchChevronHold } from './touchChevronHold.js';
  import { useAgentEventRunning } from './agentEventActivity.js';
  import {
    AGENT_EVENT_CURRENT_ICON_TEXT_CLASS,
    AGENT_EVENT_ICON_CSS_SIZE,
    AGENT_EVENT_ICON_SIZE,
    AGENT_EVENT_LINE_CLASS,
    AGENT_EVENT_TRAILING_SLOT_WIDTH,
  } from './styles.js';

  let {
    class: className = '',
    expanded = true,
    onclick,
    icon,
    title,
    outcome,
    guardianReview,
    extraBadge,
    rawArguments,
    children,
    buttonClass = '',
    iconClass = '',
    titleClass = '',
    lineClass = AGENT_EVENT_LINE_CLASS,
    contentClass = '',
    showContent,
    interactive = true,
    showChevron = true,
  }: {
    class?: string;
    expanded?: boolean;
    onclick?: (event: MouseEvent) => void;
    icon?: Snippet;
    title: Snippet;
    outcome?: { type: 'failed'; reason?: string | null } | { type: 'stopped' };
    guardianReview?: GuardianReviewItem | null;
    extraBadge?: Snippet;
    /** 只有调用提供真实参数时才展示独立入口。 */
    rawArguments?: RawToolArguments | null;
    children?: Snippet;
    buttonClass?: string;
    iconClass?: string;
    titleClass?: string;
    lineClass?: string;
    contentClass?: string;
    showContent?: boolean;
    interactive?: boolean;
    showChevron?: boolean;
  } = $props();
  const isRunning = useAgentEventRunning();

  const headerClass = 'chat-agent-event-row col-span-full col-start-1 row-start-1 grid w-full grid-cols-subgrid items-center text-left';
  const interactiveHeaderClass = `${headerClass} cursor-pointer rounded-control transition-colors duration-[var(--motion-fast)]`;
  const expandedRowClass = 'flex items-stretch w-full mt-1';
  const defaultContentClass = 'flex-1 min-w-0 overflow-hidden';
  const expandAnimationMs = 150;
  const expandAnimationStyle = `transition-duration: ${expandAnimationMs}ms`;
  const contentVisible = $derived(Boolean(children) && (showContent ?? expanded));
  const reveal = createToolArgumentsTouchReveal();
  let keepTouchSlot = $state(false);
  const dragOptions = $derived({
    ...reveal.gesture,
    enabled: rawArguments != null,
    onStart: (detail) => {
      keepTouchSlot = true;
      reveal.gesture.onStart?.(detail);
    },
  } satisfies Parameters<typeof drag>[1]);
  const swipe = $derived(rawArguments && reveal.phase !== 'closed' ? reveal.phase : undefined);
  let headerWithActions = $state<HTMLDivElement>();

  $effect(() => {
    const header = headerWithActions;
    if (!header) return;
    if (!swipe && keepTouchSlot) {
      header.addEventListener('pointermove', restoreMouseSlot, { passive: true });
      return () => header.removeEventListener('pointermove', restoreMouseSlot);
    }
    if (swipe !== 'revealed') return;
    // 用按下而非 click 收起上一行，下一行的滑动也不会留下两个入口。
    const dismissOnOutsidePress = (event: PointerEvent) => {
      if (event.target instanceof Node && !header.contains(event.target)) reveal.dismiss();
    };
    document.addEventListener('pointerdown', dismissOnOutsidePress, true);
    return () => document.removeEventListener('pointerdown', dismissOnOutsidePress, true);
  });

  function activateHeader(event: MouseEvent) {
    if (swipe === 'revealed') {
      reveal.dismiss();
      return;
    }
    onclick?.(event);
  }

  function restoreMouseSlot(event: PointerEvent) {
    if (event.pointerType === 'mouse') keepTouchSlot = false;
  }
</script>

{#snippet leadingIcon()}
  <span class="relative flex aspect-square shrink-0 items-center justify-center" style:width={AGENT_EVENT_ICON_CSS_SIZE}>
    <span
      class="agent-event-row-leading-icon flex items-center justify-center transition-opacity {showChevron
        ? 'group-hover/agent-event-row:opacity-0 group-data-[touch-chevron]/agent-event-row:opacity-0'
        : ''}"
      style={showChevron ? expandAnimationStyle : undefined}
    >
      {@render icon?.()}
    </span>
    {#if showChevron}
      <!-- 箭头替换的是事件图标，沿用同一个事件色 token，不跟随文字的前景反馈。 -->
      <span
        class="agent-event-row-chevron pointer-events-none absolute flex items-center justify-center opacity-0 transition-opacity group-hover/agent-event-row:opacity-100 group-data-[touch-chevron]/agent-event-row:opacity-100"
        style={expandAnimationStyle}
      >
        <ChevronRight
          size={AGENT_EVENT_ICON_SIZE}
          class="{AGENT_EVENT_CURRENT_ICON_TEXT_CLASS} transition-transform ease-out {expanded
            ? 'rotate-90'
            : ''}"
          style={expandAnimationStyle}
        />
      </span>
    {/if}
  </span>
{/snippet}

{#snippet primaryContent()}
  <IconLabelRow icon={leadingIcon} {iconClass} contentClass="flex items-center gap-2 {titleClass}">
    <div class="flex min-w-0 flex-1 items-baseline gap-1.5">
      {@render title()}
    </div>
  </IconLabelRow>
{/snippet}

{#snippet headerContent()}
  <!-- 运行结束只切换流光，不重建标题及异步加载的图标。 -->
  <ShimmerSurface active={isRunning()} class="col-start-1 min-w-0">
    {@render primaryContent()}
  </ShimmerSurface>
  {#if outcome || guardianReview || extraBadge}
    <div class="agent-event-trailing col-start-3 grid auto-cols-[var(--agent-event-trailing-slot-width)] grid-flow-col items-center">
      {@render trailingContent()}
    </div>
  {/if}
{/snippet}

{#snippet trailingContent()}
  {#if outcome?.type === 'failed'}
    <AgentEventFailureBadge reason={outcome.reason} />
  {:else if outcome?.type === 'stopped'}
    <AgentEventStoppedBadge />
  {/if}
  {#if guardianReview}
    <GuardianReviewBadge data={guardianReview} />
  {/if}
  {@render extraBadge?.()}
{/snippet}

{#snippet leadingLine()}
  <div class="mr-2 flex shrink-0 justify-center" style:width={AGENT_EVENT_ICON_CSS_SIZE}>
    <div class="h-full w-px rounded-full {lineClass}"></div>
  </div>
{/snippet}

{#snippet rowHeader()}
  {#if interactive}
    <button
      type="button"
      class="group/agent-event-row {interactiveHeaderClass} {buttonClass}"
      use:drag={dragOptions}
      use:touchChevronHold={showChevron}
      aria-expanded={showChevron ? expanded : undefined}
      onclick={activateHeader}
    >
      {@render headerContent()}
    </button>
  {:else}
    <div
      class="{headerClass} {buttonClass}"
      use:drag={dragOptions}
      use:touchUnavailableFeedback
    >
      {@render headerContent()}
    </div>
  {/if}
{/snippet}

<div class="w-full {className}" data-agent-event-row style:--agent-event-trailing-slot-width={`${AGENT_EVENT_TRAILING_SLOT_WIDTH}px`}>
  <div
    bind:this={headerWithActions}
    data-arguments-swipe={swipe}
    data-arguments-touch-slot={keepTouchSlot ? '' : undefined}
    style:--agent-event-arguments-offset={rawArguments ? `${reveal.offset}px` : undefined}
    class="agent-event-header group/event-header grid min-w-0 grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center {rawArguments ? '[touch-action:pan-y_pinch-zoom]' : ''}"
  >
    {@render rowHeader()}
    {#if rawArguments}
      <!-- 桌面在状态前；触屏右侧留出滑动操作位。两种位置共用同一个按钮。 -->
      <div
        inert={swipe === 'dragging'}
        class="agent-event-arguments-slot pointer-events-none relative z-10 row-start-1 flex h-0 items-center justify-center opacity-0 group-hover/event-header:pointer-events-auto group-hover/event-header:opacity-100 has-[:focus-visible]:pointer-events-auto has-[:focus-visible]:opacity-100 has-[[data-tool-arguments-active]]:opacity-100"
      >
        <ToolArgumentsControl
          source={rawArguments}
          touch={swipe !== undefined}
          onPanelActiveChange={reveal.setPanelActive}
        />
      </div>
    {/if}
  </div>
  {#if children}
    <CollapsibleContent
      open={contentVisible}
      class={expandedRowClass}
      leading={leadingLine}
      contentClass="{defaultContentClass} selectable-content {contentClass}"
    >
      {@render children?.()}
    </CollapsibleContent>
  {/if}
</div>

<style>
  .agent-event-arguments-slot {
    grid-column-start: 4;
    inline-size: 0;
    transition-property: inline-size, opacity, visibility;
    transition-duration: var(--motion-fast);
  }

  /* 保持按钮贴着滑动槽的起始边。槽收窄时，按钮随之向右移动并被裁掉。 */
  .agent-event-header[data-arguments-touch-slot] > .agent-event-arguments-slot:not(:has(:focus-visible)) {
    block-size: 2rem;
    margin-block: -1rem;
    overflow: hidden;
    justify-content: flex-start;
  }

  .agent-event-header[data-arguments-touch-slot] > .agent-event-arguments-slot:not(:has(:focus-visible))
    > :global(.agent-event-arguments-button) {
    flex: 0 0 var(--agent-event-trailing-slot-width);
    block-size: 100%;
  }

  .agent-event-header[data-arguments-swipe] > .agent-event-arguments-slot {
    inline-size: var(--agent-event-arguments-offset);
    opacity: 1;
  }

  .agent-event-header[data-arguments-swipe='dragging'] > .agent-event-arguments-slot {
    transition: none;
  }

  .agent-event-header:is([data-arguments-swipe='revealed'], [data-arguments-swipe='panel']) > .agent-event-arguments-slot {
    pointer-events: auto;
  }

  @media (prefers-reduced-motion: reduce) {
    .agent-event-arguments-slot {
      transition: none;
    }
  }

  @media (hover: none) {
    .agent-event-header:not([data-arguments-swipe]) > .agent-event-arguments-slot {
      visibility: hidden;
      /* 槽收起时宽度为零；只隐藏图标仍会把一半图标算进消息列表的横向滚动范围。 */
      overflow: clip;
    }
  }

  @media (hover: hover) {
    /* 混合输入设备收起后保留触屏格位，等真实鼠标移动或键盘聚焦再切回。 */
    .agent-event-header:not([data-arguments-swipe], [data-arguments-touch-slot]) > .agent-event-arguments-slot,
    .agent-event-header:not([data-arguments-swipe]) > .agent-event-arguments-slot:has(:focus-visible) {
      grid-column-start: 2;
      inline-size: var(--agent-event-trailing-slot-width);
    }

    .agent-event-header[data-arguments-touch-slot]:not([data-arguments-swipe]) > .agent-event-arguments-slot:not(:has(:focus-visible)) {
      opacity: 0;
      pointer-events: none;
    }
  }
</style>

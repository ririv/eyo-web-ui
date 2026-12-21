<script lang="ts">
  import { ArrowDown, Crosshair } from '@lucide/svelte';
  import { cubicOut } from 'svelte/easing';
  import { fade } from 'svelte/transition';
  import { foregroundFeedback, FROSTED_GLASS_SURFACE_CLASS } from '@ririv/shared-kit';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import * as m from '../../paraglide/messages.js';
  import type { AgentTurnRunningStatus } from '../turn/agentTurnRunningStatus.js';
  import TurnStatusIcon from '../turn/TurnStatusIcon.svelte';

  let {
    showHistoryEditLocator = false,
    historyEditLocatorLabel,
    onLocateHistoryEdit,
    showScrollToBottom = false,
    scrollToBottomLabel,
    onScrollToBottom,
    runningStatus = null,
    offset = 0,
  }: {
    showHistoryEditLocator?: boolean;
    historyEditLocatorLabel: string;
    onLocateHistoryEdit: () => void | Promise<void>;
    showScrollToBottom?: boolean;
    scrollToBottomLabel: string;
    onScrollToBottom: () => void | Promise<void>;
    runningStatus?: AgentTurnRunningStatus | null;
    /** 任务轨道展开面板的高度（px），按钮据此抬高，避免落到面板下面。 */
    offset?: number;
  } = $props();

  const POSITION_BUTTON_CLASS = `h-[34px] w-[34px] rounded-full border border-border-subtle text-text-secondary shadow-[0_12px_26px_-10px_rgba(15,23,42,0.42)] dark:shadow-[0_14px_30px_-10px_rgba(0,0,0,0.82)] ${FROSTED_GLASS_SURFACE_CLASS}`;
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const statusDescriptionId = $props.id();
  const statusDescription = $derived(
    runningStatus?.type === 'retrying'
      ? runningStatus.message
      : runningStatus?.type === 'processing'
        ? runningStatus.title ?? m.msg_agent_turn_processing()
        : undefined,
  );
  const iconPhase = $derived<AgentTurnRunningStatus['type'] | 'arrow'>(runningStatus?.type ?? 'arrow');
  const iconFade = $derived({ duration: reduceMotion.matches ? 0 : 200 });

  function floatFade(_: Element, { duration = 160 } = {}) {
    return {
      duration: reduceMotion.matches ? 0 : duration,
      easing: cubicOut,
      css: (t: number) => {
        const scale = 0.72 + t * 0.28;
        return `opacity: ${t}; transform-origin: bottom center; transform: scale(${scale});`;
      },
    };
  }
</script>

<div
  class="pointer-events-none absolute left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2"
  style="bottom: calc(0.5rem + var(--app-task-track-height) + {offset}px)"
>
  {#if showHistoryEditLocator}
    <button
      type="button"
      use:foregroundFeedback
      class="pointer-events-auto {POSITION_BUTTON_CLASS}"
      aria-label={historyEditLocatorLabel}
      title={historyEditLocatorLabel}
      onclick={onLocateHistoryEdit}
      transition:floatFade
    >
      <Crosshair data-foreground-tint size={17} class="mx-auto" />
    </button>
  {/if}
  <!-- 保留底部槽位；按钮退出时，上方的编辑定位按钮不跳动。 -->
  <div class="relative h-[34px] w-[34px]" inert={!showScrollToBottom} aria-hidden={!showScrollToBottom}>
    {#if showScrollToBottom}
      <button
        type="button"
        use:foregroundFeedback
        class="touch-target pointer-events-auto grid place-items-center {POSITION_BUTTON_CLASS}"
        style:--touch-target-size="46px"
        aria-label={scrollToBottomLabel}
        aria-describedby={statusDescription ? statusDescriptionId : undefined}
        title={scrollToBottomLabel}
        onclick={onScrollToBottom}
        transition:floatFade
      >
        <!-- 状态各自挂载图标，离场时保留原形状，只交叉淡化。 -->
        {#each [iconPhase] as phase (phase)}
          <span
            aria-hidden="true"
            class="col-start-1 row-start-1 {phase === 'retrying'
              ? 'chat-turn-retry-cycle text-[color:var(--color-chat-retry)]'
              : phase === 'processing' ? 'text-accent' : ''}"
            transition:fade={iconFade}
          >
            {#if phase === 'arrow'}
              <ArrowDown data-foreground-tint size={18} />
            {:else}
              <TurnStatusIcon {phase} />
            {/if}
          </span>
        {/each}
        {#if statusDescription}
          <span id={statusDescriptionId} class="sr-only">{statusDescription}</span>
        {/if}
      </button>
    {/if}
  </div>
</div>

<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { on } from 'svelte/events';
  import { fade } from 'svelte/transition';
  import { CircleAlert, RotateCw } from '@lucide/svelte';
  import { IconButton, useMediaQuery } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_CHAT_COLUMN_WIDTH_CLASS } from '$lib/styles/appControls';
  import {
    ChatSkeleton,
    MessageList,
    type AgentTurnRunningStatus,
    type PreserveElementPosition,
    type QueuedTurn,
  } from '@ririv/agent-ui';
  import type { SessionOverviewIndex, SessionStatePayload } from '$lib/types';
  import { renderItemsFromSession, userMessageTurnIds } from '$lib/appServer/runtime/session-turns';
  import { conversationPresentation } from '$lib/appServer/runtime/conversationPresentation.svelte';
  import type { SteeredMessage } from '$lib/appServer/runtime/steering-messages';
  import { withCollabAgentNames } from '$lib/navigation/collabAgentNames';
  import type { HistoryMessageEditMode } from './historyMessageEdit';
  import type { QueuedConversationTurn } from '@ririv/codex-api-adapter';
  import { QueuedUserTurns } from '@ririv/agent-ui';
  import { queuedConversationTurnText } from './conversationQueue.svelte';
  import { MOCK_PLATFORM_EXAMPLES, type MockPlatformExamples } from '$lib/bridge/mock/platformExamplesContext';
  import { appPlatform } from '$lib/stores/appPlatform.svelte';
  import ConversationInlineFailure from './ConversationInlineFailure.svelte';

  type BottomFade =
    | { type: 'none' }
    | { type: 'task-track'; overlayHeight: number; interactionContentHeight: number };

  let {
    session,
    steeringMessages,
    runningStatus,
    sessions,
    pendingInitialScroll,
    followingLatest,
    isLoadingHistory,
    historyFailure = null,
    onRetryInitialHistory,
    allowRightPanelSwipe = false,
    onScroll,
    onPointerDown,
    onKeyDown,
    onTouchEnd,
    onTouchMove,
    onTouchStart,
    onWheel,
    onLoadHistory,
    onEditUserMessage,
    onOpenThread,
    historyMessageEditMode,
    queuedConversationTurns,
    activeQueuedSubmissionId,
    onManageQueuedConversationTurn,
    onRemoveQueuedConversationTurn,
    onSteerQueuedConversationTurn,
    onPreserveElementPosition,
    extraTopSpace,
    extraBottomSpace = 0,
    bottomFade = { type: 'none' },
    container = $bindable(),
    content = $bindable(),
    interactionContentHeight,
  }: {
    session: SessionStatePayload;
    steeringMessages: readonly SteeredMessage[];
    runningStatus: AgentTurnRunningStatus | null;
    /** 用于解析子 Agent 名称。 */
    sessions: SessionOverviewIndex;
    pendingInitialScroll: boolean;
    followingLatest: boolean;
    isLoadingHistory: boolean;
    historyFailure?: 'initial' | 'pagination' | null;
    onRetryInitialHistory: () => Promise<void>;
    allowRightPanelSwipe?: boolean;
    onScroll: (e: Event) => void;
    onPointerDown: () => void;
    onKeyDown: (event: KeyboardEvent) => void;
    onTouchEnd: (event: TouchEvent) => void;
    onTouchMove: (event: TouchEvent) => void;
    onTouchStart: (event: TouchEvent) => void;
    onWheel: (event: WheelEvent) => void;
    onLoadHistory: () => void;
    onEditUserMessage?: (beforeTurnId: string, content: string, bubble: HTMLElement) => void;
    onOpenThread: (threadId: string) => void;
    historyMessageEditMode: HistoryMessageEditMode;
    queuedConversationTurns: QueuedConversationTurn[];
    activeQueuedSubmissionId: string | null;
    onManageQueuedConversationTurn: (entry: QueuedConversationTurn) => void;
    onRemoveQueuedConversationTurn: (queuedSubmissionId: string) => void;
    onSteerQueuedConversationTurn: (entry: QueuedConversationTurn) => void;
    onPreserveElementPosition: PreserveElementPosition;
    /** 顶部任务胶囊行与展开面板的总高度（px），不含标题栏。 */
    extraTopSpace: number;
    /** 任务轨道展开面板占据的额外高度（px），叠加到底部占位上。 */
    extraBottomSpace?: number;
    /** 仅在任务轨道存在时启用的消息 Alpha 渐隐。 */
    bottomFade?: BottomFade;
    container?: HTMLElement | null;
    content?: HTMLElement | null;
    interactionContentHeight: number;
  } = $props();

  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const mockPlatformExamples = getContext<MockPlatformExamples | null>(MOCK_PLATFORM_EXAMPLES);
  const topPadding = $derived(`calc(var(--app-header-height) + 1rem + ${extraTopSpace}px)`);
  let scrollRegionHeight = $state(0);
  // 顶栏留白以下直到输入栏上方一个间距的高度。长思考贴顶后恰好铺满这里，看起来和普通正文
  // 一样没有框高；框内最后一行停在输入栏上方，内容走完后正文才继续露出下方内容。
  const readingBlockSize = $derived(
    `calc(${scrollRegionHeight - interactionContentHeight - extraBottomSpace}px - ${topPadding} - 2 * var(--app-composer-gap) - var(--app-composer-safe-bottom))`,
  );
  let mounted = false;
  onMount(() => {
    mounted = true;
  });

  // Svelte 的 ontouchmove 默认 passive；接管经过长思考的触摸时需要取消原生滚动。
  $effect(() => {
    const element = container;
    if (!element) return;
    return on(element, 'touchmove', (event) => onTouchMove(event), { passive: false });
  });

  function historyFade() {
    return { duration: mounted && !reduceMotion.matches ? 180 : 0 };
  }

  let visibleRenderItems = $derived.by(() => {
    const items = renderItemsFromSession(session, steeringMessages);
    return withCollabAgentNames(
      mockPlatformExamples ? mockPlatformExamples(items, appPlatform.os) : items,
      sessions,
    );
  });
  let turnIdsByUserMessage = $derived(userMessageTurnIds(session.turns));
  let queuedTurns = $derived<QueuedTurn[]>(
    queuedConversationTurns.map((entry) => ({
      id: entry.id,
      text: queuedConversationTurnText(entry),
    })),
  );
  let showEmptyHistoryFailure = $derived(
    historyFailure === 'initial' &&
    visibleRenderItems.length === 0 &&
    queuedTurns.length === 0 &&
    !session.agentTurnRunning,
  );

  function withQueuedEntry(handler: (entry: QueuedConversationTurn) => void) {
    return (queuedSubmissionId: string) => {
      const entry = queuedConversationTurns.find((item) => item.id === queuedSubmissionId);
      if (entry) handler(entry);
    };
  }

  function handleScroll(e: Event) {
    onScroll(e);
  }
</script>

<div
  class="messages-viewport relative h-full min-h-0 w-full"
  data-keyboard-mask
  class:messages-task-track-fade={bottomFade.type === 'task-track'}
  style:--messages-bottom-overlay-height={bottomFade.type === 'task-track' ? `${bottomFade.overlayHeight}px` : undefined}
  style:--messages-interaction-content-height={bottomFade.type === 'task-track' ? `${bottomFade.interactionContentHeight}px` : undefined}
>
  <!-- 滚动区域允许键盘聚焦，以便键盘滚动与触摸一样显式中断定位动画。 -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    id="messages-scroll-region"
    role="region"
    aria-label={m.chat_messages_label()}
    aria-busy={session.isLoading}
    class="messages-edge-mask overlay-scrollbar-target flex h-full w-full flex-col overflow-y-auto pb-2 max-md:[touch-action:pan-y_pinch-zoom] {allowRightPanelSwipe ? '[touch-action:pan-y_pinch-zoom]' : ''}"
    style:padding-top={topPadding}
    style:--chat-reading-block-size={readingBlockSize}
    bind:clientHeight={scrollRegionHeight}
    class:invisible={pendingInitialScroll && !session.isLoading}
    bind:this={container}
    data-keyboard-scroll
    data-keyboard-follow={followingLatest ? '' : undefined}
    onscroll={handleScroll}
    onpointerdown={onPointerDown}
    onkeydown={onKeyDown}
    tabindex="0"
    ontouchcancel={onTouchEnd}
    ontouchend={onTouchEnd}
    ontouchstartcapture={onTouchStart}
    onwheel={onWheel}
  >
    <!-- 内容盒必须随实际消息高度伸缩，否则折叠可能只改变滚动范围，不触发尺寸观察。 -->
    <div
      bind:this={content}
      data-keyboard-flow
      class="chat-message-flow mx-auto flex min-h-full w-full shrink-0 flex-col {APP_CHAT_COLUMN_WIDTH_CLASS}"
    >
      {#if !session.isLoading && showEmptyHistoryFailure}
        <!-- 和正文共用顶部留白及底部占位，让重试居中于可见区域，而不是整个屏幕。 -->
        <div
          class="chat-history-empty-failure flex w-full min-w-0 flex-1 flex-col items-center justify-center px-4 py-4 text-center"
          in:fade={historyFade()}
        >
          <p class="flex items-center justify-center gap-1.5 text-sm text-text-secondary" role="alert">
            <CircleAlert size={14} class="shrink-0 text-text-muted" aria-hidden="true" />
            <span>{m.chat_load_history_failed()}</span>
          </p>
          <IconButton
            title={m.chat_retry_in_place()}
            class="min-h-11 min-w-11 text-text-secondary! hover:bg-transparent! hover:text-text-primary! active:text-text-primary! focus-visible:ring-2 focus-visible:ring-accent motion-reduce:transition-none"
            onclick={onRetryInitialHistory}
          >
            <RotateCw size={15} aria-hidden="true" />
          </IconButton>
        </div>
      {:else if !session.isLoading}
        <div class="chat-history-content w-full min-w-0" in:fade={historyFade()}>
          {#if historyFailure}
            <ConversationInlineFailure message={m.chat_load_history_failed()}
              disabled={isLoadingHistory}
              onRetry={historyFailure === 'initial' ? onRetryInitialHistory : onLoadHistory}
            />
          {/if}
          <MessageList
            items={visibleRenderItems}
            threadId={session.sessionItem.threadId}
            running={session.agentTurnRunning}
            activeTurnId={session.currentTurnId}
            {runningStatus}
            hasMoreHistory={session.hasMoreHistory && historyFailure === null}
            {isLoadingHistory}
            isRestoringPosition={pendingInitialScroll}
            updateMotion={conversationPresentation.motion}
            {onLoadHistory}
            editableTurnIds={turnIdsByUserMessage}
            editingTurnId={historyMessageEditMode.type === 'editing'
              ? historyMessageEditMode.beforeTurnId
              : null}
            {onEditUserMessage}
            {onOpenThread}
            {onPreserveElementPosition}
          >
            <QueuedUserTurns
              entries={queuedTurns}
              {activeQueuedSubmissionId}
              onManage={withQueuedEntry(onManageQueuedConversationTurn)}
              onRemove={onRemoveQueuedConversationTurn}
              onSteer={withQueuedEntry(onSteerQueuedConversationTurn)}
            />
          </MessageList>
        </div>
      {/if}

      <!-- 只测内容。上下间距和安全区与输入栏在同一次布局中生效；如果等
           ResizeObserver 回传含安全区的总高，收键盘后会再次贴底，正文反向上跳。 -->
      <div
        class="chat-flow-bottom-reserve w-full shrink-0"
        data-ios-keyboard-inset
        style:height={`calc(var(--app-composer-accessory-reserve) + ${interactionContentHeight + extraBottomSpace}px + 2 * var(--app-composer-gap) + var(--app-composer-safe-bottom) + var(--messages-history-overlap, 0px))`}
        aria-hidden="true"
      ></div>
    </div>
  </div>
  {#if session.isLoading}
    <!-- 骨架留在视口，不参与消息滚动或占位，历史定位时也能原地淡出。 -->
    <div
      class="chat-history-skeleton messages-edge-mask pointer-events-none absolute inset-0 overflow-hidden"
      style:padding-top={topPadding}
      aria-hidden="true"
      out:fade={historyFade()}
    >
      <div class="mx-auto w-full {APP_CHAT_COLUMN_WIDTH_CLASS}">
        <ChatSkeleton />
      </div>
    </div>
  {/if}
</div>

<style>
  /* 鼠标滚轮由浏览器接力；触摸纵向由单向接力控制器处理，避免同时有两套滚动。 */
  #messages-scroll-region :global([data-tool-detail-scroll='overflow']) {
    overscroll-behavior-y: auto;
    touch-action: pan-x pinch-zoom;
  }
  /* iOS 的原生滚动层会恢复旧偏移。触摸及惯性期间只允许协调器写两层位置。 */
  #messages-scroll-region:global([data-tool-detail-touch-body-isolated]),
  #messages-scroll-region :global([data-tool-detail-touch-isolated]) {
    overflow-y: hidden;
  }
  /* 限制键盘动画产生的外部溢出，不能把它算进外层布局。 */
  :global([data-ios-docked-keyboard-host]) .messages-viewport {
    overflow: clip;
    /* 正文在原生历史栏背后继续绘制，输入栏仍停在历史栏上方。
       底部占位加回同样的长度，让贴底位置和最大滚动距离保持不变。 */
    --messages-history-overlap: var(--app-ios-keyboard-history-overlap, 0px);
    block-size: calc(100% + var(--messages-history-overlap));
    flex-shrink: 0;
    /* 遮罩一直以未被键盘遮挡的高度为准。最终缩短正文视口时补回高度差，
       让上下边缘的渐隐保持原位，不随输入框移动，也不在键盘停稳后跳转。 */
    /* 收键盘时 WebKit 的 env() 会比正文晚恢复；用同一份原生安全区，
       避免无遮罩的白图先露出来、再整条变暗。 */
    --messages-composer-bottom-gap: calc(var(--app-ios-window-safe-bottom) + 0.5rem);
    --messages-mask-height: calc(
      100% + var(--app-ios-unoccluded-height, 0px) - var(--app-ios-keyboard-height, 0px) -
        var(--messages-history-overlap)
    );
    -webkit-mask-image: var(--messages-edge-gradient);
    mask-image: var(--messages-edge-gradient);
    -webkit-mask-size: 100% var(--messages-mask-height);
    mask-size: 100% var(--messages-mask-height);
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
  }

  /* Android 只平移内部滚动视口，渐隐留在外层，顶部贴标题，底部跟随实际键盘。 */
  .messages-viewport:global([data-android-ime-motion]) {
    overflow: clip;
    mask-image: var(--messages-edge-gradient);
    mask-repeat: no-repeat;
  }

  .messages-viewport:global([data-android-ime-motion]) .messages-edge-mask,
  :global([data-ios-docked-keyboard-host]) .messages-edge-mask {
    -webkit-mask-image: none;
    mask-image: none;
  }

  .messages-viewport {
    --messages-composer-bottom-gap: calc(var(--app-composer-safe-bottom) + 0.5rem);
    --messages-bottom-edge-height: calc(
      var(--messages-composer-bottom-gap) + var(--radius-composer)
    );
    /* 输入栏下方不在安全留白中重新显现完整正文。 */
    --messages-mask-end:
      #000 calc(100% - var(--messages-bottom-edge-height)),
      rgb(0 0 0 / 25%) calc(100% - var(--messages-bottom-edge-height)),
      rgb(0 0 0 / 25%) 100%;
    /* 标题背后的正文只留一点痕迹，最后 1rem 恢复到完整，不延伸到任务轨道。 */
    --messages-header-fade:
      rgb(0 0 0 / 8%) 0,
      rgb(0 0 0 / 8%) calc(var(--app-header-height) - 1rem),
      #000 var(--app-header-height);
    --messages-edge-gradient: linear-gradient(
      to bottom,
      var(--messages-header-fade),
      var(--messages-mask-end)
    );
  }

  .messages-edge-mask {
    -webkit-mask-image: var(--messages-edge-gradient);
    mask-image: var(--messages-edge-gradient);
  }

  /*
   * 任务轨道只改变消息像素的 Alpha，不混入主题颜色。
   * 末端保留 25% 消息像素；完整覆盖输入框上圆角后才在毛玻璃内部恢复完整像素，
   * 输入栏下方再回到同一可见度，避免遮罩分界与圆角抗锯齿相交而露出细缝。
   */
  .messages-task-track-fade {
    --messages-composer-top-corner-end: calc(
      100% - var(--messages-composer-bottom-gap) - var(--messages-interaction-content-height) +
        var(--radius-composer)
    );

    --messages-mask-end:
      #000 calc(100% - var(--messages-bottom-overlay-height) - var(--app-task-track-fade)),
      rgb(0 0 0 / 25%) calc(100% - var(--messages-bottom-overlay-height)),
      rgb(0 0 0 / 25%) var(--messages-composer-top-corner-end),
      #000 var(--messages-composer-top-corner-end),
      #000 calc(100% - var(--messages-bottom-edge-height)),
      rgb(0 0 0 / 25%) calc(100% - var(--messages-bottom-edge-height)),
      rgb(0 0 0 / 25%) 100%;
  }
</style>

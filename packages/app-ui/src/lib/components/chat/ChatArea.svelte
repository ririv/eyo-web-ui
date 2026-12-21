<script lang="ts">
  import { getContext } from 'svelte';
  import { provideConversationDisclosure, setMessageQuote } from '@ririv/agent-ui';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { APP_CHAT_COLUMN_WIDTH_CLASS } from '$lib/styles/appControls';
  import type {
    NewSessionIntent,
    SessionStatePayload,
    WorkspaceItem,
  } from '$lib/types';
  import LandingPage from '../landing/LandingPage.svelte';
  import ChatSessionHeader from './conversation/ChatSessionHeader.svelte';
  import MessagesArea from './conversation/MessagesArea.svelte';
  import { installChatFlingButtonTap } from './conversation/chatFlingButtonTap';
  import InteractionArea from './interaction/InteractionArea.svelte';
  import { allowsDirectInput } from '$lib/subagents/directInput';
  import { createConversationRequestResponses } from './interaction/conversationRequestResponses.svelte';
  import ConversationTaskTrack from './task-track/ConversationTaskTrack.svelte';
  import { ConversationPositionControls } from '@ririv/agent-ui';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { RightPanelControl } from '$lib/plugins/rightPanels';
  import { activeConversationPlan } from './task-track/activeConversationPlan';
  import { activeTurnRunningStatus } from '$lib/appServer/runtime/agentTurnStatus';
  import { serverRetryStore } from '$lib/stores/serverRetryStore.svelte';
  import { buildThreadBreadcrumbs } from '$lib/navigation/threadBreadcrumbs';
  import { buildSubagentTree, type SubagentTrackIndex } from '$lib/subagents/subagentTree';
  import { mockTaskTrack } from '$lib/components/debug/mockTaskTrack.svelte';
  import { createConversationComposer } from './conversation/conversationComposer.svelte';
  import { createConversationScroll } from './conversation/conversationScroll.svelte';
  import { OverlayScrollbar } from '@ririv/agent-ui';
  import type { TaskTrackAppearance } from '@ririv/shared-kit';
  import { isMock } from '$lib/bridge/mockMode';
  import { mockChatFailure } from '$lib/components/debug/mock-scenarios/chatFailures.svelte';
  import type { LayoutMode } from '$lib/viewport/layoutMode';
  import type { SessionOverviewIndex } from '$lib/types';
  import type { ContextUsagePlacement } from './input/context/contextUsage';

  let {
    layout,
    session,
    taskTrackAppearance,
    subagentTrack,
    sessionOverview,
    activeSessionId,
    newSessionIntent,
    onOpenSidebar,
    desktopSidebarOpen = true,
    rightPanel = null,
    workspaces = [],
    onNewSessionIntentChange,
    onQuickCreateProject,
    onOpenSession,
    showComposerPet = false,
  }: {
    layout: LayoutMode;
    session: SessionStatePayload | null;
    taskTrackAppearance?: TaskTrackAppearance;
    subagentTrack: SubagentTrackIndex;
    sessionOverview: SessionOverviewIndex;
    activeSessionId: string | null;
    newSessionIntent: NewSessionIntent;
    onOpenSidebar: () => void;
    desktopSidebarOpen?: boolean;
    rightPanel?: RightPanelControl | null;
    workspaces?: WorkspaceItem[];
    onNewSessionIntentChange?: (intent: NewSessionIntent) => void;
    onQuickCreateProject?: () => void;
    onOpenSession: (threadId: string) => void;
    showComposerPet?: boolean;
  } = $props();

  provideConversationDisclosure();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  // 当前只启用顶部轨道，底部接法保留；输入栏上方的预留空间不随轨道位置变化。
  const taskTrackLayout: { placement: 'top' | 'bottom' } = { placement: 'top' };
  const showBottomTaskTrack = taskTrackLayout.placement === 'bottom';

  let messagesContainer: HTMLDivElement | undefined = $state();
  let messagesContent: HTMLDivElement | undefined = $state();
  // 跟随胶囊行的实测高度（含顶栏间距），正文与轨道只走一套进出场动画。
  let topTaskTrackRect = $state<DOMRectReadOnly>();
  const topTaskTrackHeight = $derived(topTaskTrackRect?.height ?? 0);
  /** 点击展开或固定顶部面板时，正文让位，滚动区域和顶栏渐隐仍留在原位。 */
  let topTaskPanelHeight = $state(0);
  const topMessageReserve = $derived(topTaskTrackHeight + topTaskPanelHeight);
  /** 点击展开或固定底部面板时，为消息列表追加底部留白。 */
  let taskPanelHeight = $state(0);
  /** 底部面板一旦可见就上报高度，仅用于输入区的渐隐范围。 */
  let taskPanelVisualHeight = $state(0);
  /** 任务轨道下方交互内容的实测高度。 */
  let interactionContentHeight = $state(0);
  /** 底部输入区的实测高度；输入区浮在消息之上，消息末尾需预留同等空间。 */
  let interactionAreaHeight = $state(0);
  let bottomOverlayHeight = $derived(interactionAreaHeight + (showBottomTaskTrack ? taskPanelHeight : 0));

  const conversationScroll = createConversationScroll({
    bridge,
    getActiveSessionId: () => activeSessionId,
    getSession: () => session,
    getInitialHistoryStatus: bridge.initialHistoryStatus,
    getContainer: () => messagesContainer,
    getContent: () => messagesContent,
    // 顶部留白改变滚动区的内容盒，由 ResizeObserver 统一处理贴底与阅读锚点。
    getBottomOverlayHeight: () => bottomOverlayHeight,
  });
  const mockFailure = $derived(isMock && mockChatFailure.current?.threadId === activeSessionId
    ? mockChatFailure.current : null);
  const conversationContext = {
    bridge,
    getActiveSessionId: () => activeSessionId,
    getSession: () => session,
    getMockFailure: () => mockFailure,
  };
  const requests = createConversationRequestResponses(conversationContext);
  const composer = createConversationComposer({
    ...conversationContext,
    getNewSessionIntent: () => newSessionIntent,
    getMessagesContainer: () => messagesContainer,
    conversationScroll,
    onAccepted: requests.clearFeedback,
  });
  setMessageQuote(() => composer.quoteHandler);

  let threadBreadcrumbs = $derived(
    activeSessionId ? buildThreadBreadcrumbs(activeSessionId, sessionOverview) : [],
  );
  const contextUsagePlacement = $derived<ContextUsagePlacement>(
    layout === 'stacked' && threadBreadcrumbs.length === 1 ? 'session-menu' : 'composer',
  );

  function confirmContextCompaction() {
    if (!activeSessionId) return;
    const threadId = activeSessionId;
    dialogStore.confirm({
      title: m.chat_compact_session_title(),
      message: m.chat_compact_session_confirm(),
      confirmText: m.context_usage_compact(),
      onConfirm: () => bridge.threadCompactStart(threadId),
    });
  }

  let topLevelSubagentTree = $derived.by(() => {
    const rootThreadId = threadBreadcrumbs[0]?.threadId;
    return rootThreadId ? buildSubagentTree(rootThreadId, subagentTrack) : [];
  });
  /** 主会话与子代理会话统一在任务轨道展示整棵子代理树，并高亮当前线程。 */
  let trackSubagents = $derived.by(() => {
    if (isMock && mockTaskTrack.subagents === 'hidden') return null;
    const root = threadBreadcrumbs[0];
    const current = threadBreadcrumbs.at(-1);
    if (!root || !current || topLevelSubagentTree.length === 0) return null;
    return { root, nodes: topLevelSubagentTree, currentThreadId: current.threadId };
  });
  let messagesSession = $derived(
    session
      ? {
          ...session,
          turns: conversationScroll.visibleTurnStart === 0
            ? session.turns
            : session.turns.slice(conversationScroll.visibleTurnStart),
          hasMoreHistory: conversationScroll.visibleTurnStart > 0 || session.hasMoreHistory,
          isLoading: conversationScroll.historyFailure !== 'initial' &&
            (session.isLoading || conversationScroll.isLoadingInitialHistory),
        }
      : null,
  );
  const runningStatus = $derived(session ? activeTurnRunningStatus(session, serverRetryStore.signal) : null);
  const steeringMessages = $derived(session ? bridge.steeringMessages.forThread(session.sessionItem.threadId) : []);
  $effect(() => {
    if (session) bridge.steeringMessages.reconcile(session);
  });

  const activePlan = $derived(session ? activeConversationPlan(session) : null);
  let hasTaskTrack = $derived(
    Boolean(activePlan) ||
      Boolean(trackSubagents) ||
      Boolean(session?.activeBackgroundTasks.length),
  );
  let messagesBottomFade = $derived(
    hasTaskTrack && showBottomTaskTrack
      ? {
          type: 'task-track' as const,
          overlayHeight: interactionAreaHeight + taskPanelVisualHeight,
          interactionContentHeight,
        }
      : { type: 'none' as const },
  );

  function handleOpenThread(threadId: string) {
    void bridge.openSession(threadId);
  }

  function attachFlingButtonTap(root: HTMLElement) {
    return { destroy: installChatFlingButtonTap(root, () => messagesContainer) };
  }

</script>

{#snippet taskTrack(trackSession: SessionStatePayload, placement: 'top' | 'bottom')}
  <ConversationTaskTrack
    session={trackSession}
    appearance={taskTrackAppearance}
    plan={activePlan}
    subagents={trackSubagents}
    {placement}
    pillBackground={placement === 'top'
      ? 'var(--chat-header-control-fill)'
      : 'var(--color-composer-background)'}
    onOpenThread={handleOpenThread}
    onPanelHeightChange={placement === 'bottom'
      ? (height: number) => (taskPanelHeight = height)
      : (height: number) => (topTaskPanelHeight = height)}
    onPanelVisualHeightChange={placement === 'bottom'
      ? (height: number) => (taskPanelVisualHeight = height)
      : undefined}
  />
{/snippet}

{#snippet composerTaskTrack()}
  {#if session}{@render taskTrack(session, 'bottom')}{/if}
{/snippet}

<section
  class="chat-floating-controls relative z-[1] flex min-w-0 flex-1 flex-col"
  data-keyboard-chat
  use:attachFlingButtonTap
>
  {#if session}
    <ChatSessionHeader
      {session}
      {activeSessionId}
      breadcrumbs={threadBreadcrumbs}
      onOpenThread={handleOpenThread}
      {onOpenSidebar}
      {rightPanel}
      rightPanelGestureTarget={messagesContainer}
      {workspaces}
      {contextUsagePlacement}
      onCompact={confirmContextCompaction}
    />

    <div
      class="chat-main-window chat-layout-gutter relative flex min-h-0 flex-1 flex-col"
    >
      {#if !showBottomTaskTrack}
        <div
          bind:contentRect={topTaskTrackRect}
          class="pointer-events-none absolute top-[var(--app-header-height)] z-30 mx-auto {APP_CHAT_COLUMN_WIDTH_CLASS}"
          style="inset-inline: var(--chat-layout-gutter-size);"
        >
          {@render taskTrack(session, 'top')}
        </div>
      {/if}

      <div class="relative flex min-h-0 flex-1 flex-col">
        <MessagesArea
          session={messagesSession ?? session}
          {steeringMessages}
          sessions={sessionOverview}
          {runningStatus}
          pendingInitialScroll={conversationScroll.pendingInitialScroll}
          isLoadingHistory={conversationScroll.isLoadingHistory}
          historyFailure={conversationScroll.historyFailure}
          onRetryInitialHistory={conversationScroll.retryInitialHistory}
          allowRightPanelSwipe={rightPanel !== null && rightPanel.inputMode !== 'pointer'}
          onScroll={conversationScroll.handleScroll}
          onPointerDown={conversationScroll.handlePointerDown}
          onKeyDown={conversationScroll.handleKeyDown}
          onTouchEnd={conversationScroll.handleTouchEnd}
          onTouchMove={conversationScroll.handleTouchMove}
          onTouchStart={conversationScroll.handleTouchStart}
          onWheel={conversationScroll.handleWheel}
          onLoadHistory={conversationScroll.loadHistory}
          onEditUserMessage={allowsDirectInput(session.sessionItem) ? composer.handleEditUserMessage : undefined}
          historyMessageEditMode={composer.historyMessageEditMode}
          onOpenThread={handleOpenThread}
          extraBottomSpace={showBottomTaskTrack ? taskPanelHeight : 0}
          bottomFade={messagesBottomFade}
          queuedConversationTurns={composer.queue.queuedTurns}
          activeQueuedSubmissionId={composer.queue.activeQueuedSubmissionId}
          onManageQueuedConversationTurn={composer.queue.manageQueuedConversationTurn}
          onRemoveQueuedConversationTurn={(id) => void composer.queue.handleRemoveQueuedConversationTurn(id)}
          onSteerQueuedConversationTurn={(entry) => void composer.queue.handleSteerQueuedConversationTurn(entry)}
          onPreserveElementPosition={conversationScroll.preserveElementPosition}
          extraTopSpace={topMessageReserve}
          followingLatest={conversationScroll.followingLatest}
          bind:container={messagesContainer}
          bind:content={messagesContent}
          {interactionContentHeight}
        />

        <div class="pointer-events-none absolute inset-0 mx-auto w-full {APP_CHAT_COLUMN_WIDTH_CLASS}" data-keyboard-shift="bottom">
          <ConversationPositionControls
            showHistoryEditLocator={composer.historyMessageEditMode.type === 'editing'}
            historyEditLocatorLabel={m.chat_locate_editing_message()}
            onLocateHistoryEdit={composer.locateHistoryMessageEdit}
            showScrollToBottom={conversationScroll.showScrollToBottom}
            scrollToBottomLabel={m.chat_scroll_to_bottom()}
            onScrollToBottom={conversationScroll.smoothScrollToBottom}
            {runningStatus}
            offset={bottomOverlayHeight}
          />
        </div>
        <!-- 滚动条靠近聊天列边缘，轨道避开系统安全区，正文仍延伸到边缘。 -->
        <div class="messages-scrollbar-rail pointer-events-none absolute z-30 w-4" data-ios-keyboard-inset>
          <OverlayScrollbar
            container={messagesContainer}
            content={messagesContent}
            controls="messages-scroll-region"
            label={m.scrollbar_messages()}
            nestedSelector="[data-nested-scroll]"
            onDragStart={conversationScroll.handleScrollbarDragStart}
            onDragEnd={conversationScroll.handleScrollbarDragEnd}
          />
        </div>
      </div>

      <div
        class="pointer-events-none absolute bottom-0 z-30 mx-auto w-auto {APP_CHAT_COLUMN_WIDTH_CLASS}"
        style="inset-inline: var(--chat-layout-gutter-size);"
        bind:clientHeight={interactionAreaHeight}
        data-keyboard-shift="bottom"
      >
        <div class="pointer-events-auto">
          <InteractionArea
            {session}
            feedback={requests.feedback}
            taskTrack={showBottomTaskTrack ? composerTaskTrack : undefined}
            handleSend={composer.handleComposerSend}
            sendFailure={composer.failure}
            generationFailure={composer.submission.generationFailure}
            interactionFailure={requests.failure}
            handleLoadHistory={conversationScroll.loadHistory}
            handleSubmitUserInput={requests.handleSubmitUserInput}
            handleCancelUserInput={requests.handleCancelUserInput}
            handleResolveElicitation={requests.handleResolveElicitation}
            handleDenyApproval={requests.handleDenyApproval}
            handleApproveApproval={requests.handleApproveApproval}
            handleInterrupt={composer.submission.interrupt}
            handleContinue={composer.submission.continueGeneration}
            bind:userInputAnswers={requests.answers}
            bind:inputMethods={composer.inputMethods}
            historyMessageEditMode={composer.historyMessageEditMode}
            onCancelHistoryMessageEdit={composer.handleCancelHistoryMessageEdit}
            queueManagementMode={composer.queueManagementMode}
            queuedConversationTurns={composer.queue.queuedTurns}
            onSelectQueuedConversationTurn={composer.queue.handleSelectQueuedConversationTurn}
            onRemoveManagedQueuedConversationTurn={composer.queue.removeManagedQueuedConversationTurn}
            onReorderQueuedConversationTurns={composer.queue.handleReorderQueuedConversationTurns}
            onCancelQueueManagement={composer.queue.closeQueueManagement}
            bind:interactionContentHeight
            {workspaces}
            {newSessionIntent}
            {onNewSessionIntentChange}
            {contextUsagePlacement}
            onCompact={confirmContextCompaction}
          />
        </div>
      </div>
    </div>
  {:else}
    <LandingPage
      {layout}
      showComposerPet={showComposerPet && activeSessionId === null}
      {onOpenSidebar}
      onsend={composer.submission.send}
      sendFailure={composer.failure}
      sessions={sessionOverview}
      {workspaces}
      {newSessionIntent}
      {onNewSessionIntentChange}
      {onQuickCreateProject}
      {onOpenSession}
    />
  {/if}
</section>

<style>
  .messages-scrollbar-rail {
    inset-block: var(--app-safe-area-top) var(--app-composer-safe-bottom);
    right: calc(
      3px + var(--chat-scrollbar-safe-right, var(--app-safe-area-right)) -
      var(--chat-layout-gutter-size)
    );
  }

</style>

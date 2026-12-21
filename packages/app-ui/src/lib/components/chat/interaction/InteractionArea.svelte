<script lang="ts">
  import { getContext, onDestroy, onMount, type Snippet } from 'svelte';
  import { fade, fly, type TransitionConfig } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import { readViewportGeometry, subscribeViewportGeometry } from '$lib/viewport/visualViewport';
  import { ApprovalCard, ApprovalKind, McpElicitationCard, UserInputCard } from '@ririv/agent-ui';
  import InputArea from '../input/InputArea.svelte';
  import ComposerDock from './ComposerDock.svelte';
  import ConversationReadOnlyNotice from './ConversationReadOnlyNotice.svelte';
  import ConversationInlineFailure from '../conversation/ConversationInlineFailure.svelte';
  import type { ConversationGenerationFailure, ConversationSendFailure } from '../conversation/conversationSubmission.svelte';
  import { allowsDirectInput } from '$lib/subagents/directInput';
  import type { ContextUsagePlacement } from '../input/context/contextUsage';
  import PhoneControlApprovalCard from '$lib/components/android/PhoneControlApprovalCard.svelte';
  import SshExecutionApprovalCard from '$lib/components/execution/SshExecutionApprovalCard.svelte';
  import { HOST_APPROVALS_CONTEXT_KEY, type HostApprovals } from '$lib/hostApprovals';
  import {
    conversationRequestCardKey,
    selectConversationInteraction,
  } from './conversationInteraction';
  import { fileChangeApprovalItem, fileChangeApprovalLines } from './fileChangeApproval';

  import * as m from '$lib/paraglide/messages.js';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { ElicitationContent, ElicitationMetadata, UserInputAnswers } from '@ririv/agent-ui';
  import type { SessionStatePayload, NewSessionIntent, WorkspaceItem } from '$lib/types';
  import type { ComposerInput, QueuedConversationTurn } from '@ririv/codex-api-adapter';
  import type { HistoryMessageEditMode } from '../conversation/historyMessageEdit';
  import type {
    QueueManagementComposerMethods,
    QueueManagementMode,
  } from '../conversation/conversationQueue.svelte';

  type ComposerSubmission = { text: string; input: ComposerInput[] };
  let viewportHeight = $state(readViewportGeometry('shell').height);
  onMount(() =>
    subscribeViewportGeometry((geometry) => {
      viewportHeight = geometry.height;
    }, 'shell'),
  );

  let {
    session,
    taskTrack,
    userInputAnswers = $bindable(),
    inputMethods = $bindable(),
    feedback = false,
    handleSend,
    sendFailure = null,
    generationFailure = null,
    interactionFailure = null,
    handleLoadHistory,
    handleSubmitUserInput,
    handleCancelUserInput,
    handleResolveElicitation,
    handleDenyApproval,
    handleApproveApproval,
    handleInterrupt,
    handleContinue,
    onCompact,
    contextUsagePlacement,
    historyMessageEditMode,
    onCancelHistoryMessageEdit,
    queueManagementMode,
    queuedConversationTurns,
    onSelectQueuedConversationTurn,
    onRemoveManagedQueuedConversationTurn,
    onReorderQueuedConversationTurns,
    onCancelQueueManagement,
    interactionContentHeight = $bindable(0),
    workspaces = [],
    newSessionIntent = { type: 'default' },
    onNewSessionIntentChange,
  }: {
    session: SessionStatePayload;
    taskTrack?: Snippet;
    userInputAnswers: UserInputAnswers;
    inputMethods: QueueManagementComposerMethods | null;
    feedback?: boolean;
    handleSend: (
      submission: ComposerSubmission,
      options?: { mode?: 'chat' | 'plan'; delivery?: 'queue' | 'steer' },
    ) => boolean | Promise<boolean>;
    sendFailure?: ConversationSendFailure | null;
    generationFailure?: ConversationGenerationFailure | null;
    interactionFailure?: { key: string; retry: () => void } | null;
    handleLoadHistory: () => void;
    handleSubmitUserInput: () => void;
    handleCancelUserInput: () => void;
    handleResolveElicitation: (
      decision: 'accept' | 'decline' | 'cancel',
      content?: ElicitationContent,
      meta?: ElicitationMetadata,
    ) => void;
    handleDenyApproval: () => void;
    handleApproveApproval: (actionId?: string) => void;
    handleInterrupt: () => void | Promise<void>;
    handleContinue: () => Promise<void>;
    onCompact: () => void;
    contextUsagePlacement: ContextUsagePlacement;
    historyMessageEditMode: HistoryMessageEditMode;
    onCancelHistoryMessageEdit: () => void;
    queueManagementMode: QueueManagementMode;
    queuedConversationTurns: QueuedConversationTurn[];
    onSelectQueuedConversationTurn: (
      entry: QueuedConversationTurn,
      submission: ComposerSubmission,
    ) => boolean | Promise<boolean>;
    onRemoveManagedQueuedConversationTurn: () => void;
    onReorderQueuedConversationTurns: (queuedSubmissionIds: string[]) => void;
    onCancelQueueManagement: () => void;
    /** 任务轨道下方交互内容的实测高度，用于衔接输入框毛玻璃。 */
    interactionContentHeight?: number;
    workspaces?: WorkspaceItem[];
    newSessionIntent?: NewSessionIntent;
    onNewSessionIntentChange?: (intent: NewSessionIntent) => void;
  } = $props();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const canCompose = $derived(allowsDirectInput(session.sessionItem));

  let canContinue = $derived(
    !session.agentTurnRunning && session.turns.at(-1)?.status === 'interrupted',
  );
  const hostApprovals = getContext<HostApprovals>(HOST_APPROVALS_CONTEXT_KEY);
  const interaction = $derived(selectConversationInteraction(session, hostApprovals));
  const hasRequestCard = $derived(interaction !== null);
  const requestCard = $derived.by(() => {
    if (!interaction) return null;
    const threadId = session.sessionItem.threadId;
    return {
      ...interaction,
      threadId,
      key: conversationRequestCardKey(threadId, interaction.request),
    };
  });
  const swapKey = $derived(requestCard?.key ?? (canCompose ? 'composer' : 'read-only'));
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const SWAP_DURATION = 240;
  const REQUEST_FADE_DURATION = 200;
  /** 请求卡片与输入框切换：新内容轻微上浮淡入，旧内容原地淡出。 */
  let swapIn = $derived({
    y: 8,
    duration: reducedMotion.matches ? 0 : SWAP_DURATION,
    easing: cubicOut,
  });
  function swapOut(node: HTMLElement): TransitionConfig {
    return fade(node, { duration: reducedMotion.matches ? 0 : SWAP_DURATION / 2 });
  }

  function requestHandoffIn(node: HTMLElement): TransitionConfig {
    return fade(node, {
      duration: reducedMotion.matches ? 0 : REQUEST_FADE_DURATION,
      easing: cubicOut,
    });
  }

  function requestHandoffOut(_node: HTMLElement, threadId: string): TransitionConfig {
    // 只有同一会话的下一张卡接手；最后一张由整个请求区域原地淡出。
    if (reducedMotion.matches || requestCard?.threadId !== threadId) {
      return { duration: 0 };
    }
    return {
      duration: REQUEST_FADE_DURATION,
      // 先用旧卡盖住底色，等新卡接近不透明时再退出，避免交接时两张卡一起变透。
      css: (remaining) => `opacity: ${Math.min(1, remaining * 3)};`,
    };
  }

  let swapContainer = $state<HTMLDivElement | null>(null);
  let shownSwapKey: string | null = null;
  let heightAnimation: Animation | null = null;
  let heightFrame: number | null = null;

  function releaseSwapHeight(container: HTMLDivElement) {
    container.style.height = '';
    container.style.overflow = '';
  }

  function cancelSwapHeight() {
    if (heightFrame !== null) cancelAnimationFrame(heightFrame);
    heightFrame = null;
    heightAnimation?.cancel();
    heightAnimation = null;
  }
  onDestroy(cancelSwapHeight);

  /** 切换前锁住当前高度，避免新内容在第一帧直接撑开整块区域。 */
  $effect.pre(() => {
    const next = swapKey;
    const container = swapContainer;
    const previous = shownSwapKey;
    shownSwapKey = next;
    if (!container || previous === null || previous === next) return;
    if (reducedMotion.matches) {
      cancelSwapHeight();
      releaseSwapHeight(container);
      return;
    }
    const from = container.getBoundingClientRect().height;
    cancelSwapHeight();
    container.style.height = `${from}px`;
    container.style.overflow = 'hidden';
    heightFrame = requestAnimationFrame(() => {
      heightFrame = null;
      animateSwapHeight(container, from);
    });
  });

  /** 从旧高度过渡到新内容高度，容器底部对齐，卡片像抽屉一样自下而上展开或收起。 */
  function animateSwapHeight(container: HTMLDivElement, from: number) {
    const incoming = [...container.children].find(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && !child.inert,
    );
    if (!incoming) {
      releaseSwapHeight(container);
      return;
    }
    const to = incoming.getBoundingClientRect().height;
    if (Math.abs(to - from) < 0.5) {
      releaseSwapHeight(container);
      return;
    }
    const animation = container.animate([{ height: `${from}px` }, { height: `${to}px` }], {
      duration: SWAP_DURATION,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    });
    heightAnimation = animation;
    // 被新一轮切换取消时不释放，新一轮已经接管了锁定高度。
    animation.onfinish = () => {
      if (heightAnimation !== animation) return;
      heightAnimation = null;
      releaseSwapHeight(container);
    };
  }

</script>

<div
  class="pb-composer-safe relative w-full flex-none bg-transparent pt-[var(--app-composer-gap)]"
  data-ios-keyboard-inset
>
  {#if hasRequestCard}
    <!-- 实底请求卡片需要盖住安全区。普通输入栏只留布局空隙，不额外绘制玻璃底板。 -->
    <div aria-hidden="true" class="pointer-events-none absolute inset-x-0 bottom-0 h-[var(--app-composer-safe-bottom)] bg-bg-primary"></div>
  {/if}

  <!-- 请求卡片与输入栏（连同任务轨道）互斥，切换时新旧内容交叉过渡。 -->
  <div
    bind:this={swapContainer}
    class="relative flex w-full flex-col justify-end"
    bind:clientHeight={interactionContentHeight}
  >
    {#if requestCard}
      <div
        role="region"
        aria-label={m.chat_review_request()}
        class="interaction-swap-surface relative z-10 w-full rounded-2xl"
        in:fly={swapIn}
        out:swapOut
      >
        <!-- 按请求保留离场内容；Svelte 在离场期间禁止与旧卡交互。 -->
        {#each [requestCard] as card (card.key)}
          {@const { request, remaining: remainingRequests } = card}
          {@const failure = interactionFailure?.key === card.key ? interactionFailure : null}
          {#snippet cardFeedback()}
            {#if failure}
              <ConversationInlineFailure message={m.chat_interaction_send_failed_inline()}
                onRetry={failure.retry} inset="none" />
            {/if}
          {/snippet}
          <div
            class="relative z-[1]"
            data-request-card
            in:requestHandoffIn
            out:requestHandoffOut={card.threadId}
          >
            {#if request.type === 'ssh'}
              <SshExecutionApprovalCard
                request={request.value.request}
                {remainingRequests}
                {viewportHeight}
                onDecide={request.value.decide}
              />
            {:else if request.type === 'phoneControl'}
              <PhoneControlApprovalCard
                request={request.value.request}
                {remainingRequests}
                {viewportHeight}
                onDecide={request.value.decide}
              />
            {:else if request.type === 'userInput'}
              <UserInputCard
                pending={request.value}
                bind:answers={userInputAnswers}
                {remainingRequests}
                {viewportHeight}
                feedback={failure ? cardFeedback : undefined}
                onCancel={handleCancelUserInput}
                onSubmit={handleSubmitUserInput}
              />
            {:else if request.type === 'elicitation'}
              <McpElicitationCard
                pending={request.value}
                {remainingRequests}
                {viewportHeight}
                feedback={failure ? cardFeedback : undefined}
                onCancel={() => handleResolveElicitation('decline')}
                onOpenAuthorizationUrl={(url: string) => void bridge.openAuthorizationUrl(url)}
                onSubmit={(content: ElicitationContent) =>
                  handleResolveElicitation('accept', content, request.value.meta ?? null)}
              />
            {:else if request.type === 'approval'}
              <ApprovalCard
                {viewportHeight}
                feedback={failure ? cardFeedback : undefined}
                approval={request.value}
                patchSummary={request.value.kind === ApprovalKind.Patch ? {
                  lines: fileChangeApprovalLines(session, request.value),
                  waiting: m.approval_patch_waiting_files(),
                  changes: fileChangeApprovalItem(session, request.value)?.changes ?? [],
                  diffLabel: m.approval_patch_view_diff(),
                } : undefined}
                {remainingRequests}
                onDeny={handleDenyApproval}
                onApprove={handleApproveApproval}
              />
            {/if}
          </div>
        {/each}
      </div>
    {:else}
      <div class="interaction-swap-surface relative z-30 w-full" in:fly={swapIn} out:swapOut>
        <ComposerDock track={taskTrack}>
          {#snippet composer()}
            {#if canCompose}
            <InputArea
              {feedback}
              threadId={session.sessionItem.threadId}
              sentTurns={session.turns}
              cwd={session.sessionItem.cwd ?? null}
              onRef={(methods) => {
                inputMethods = methods;
                return () => { if (inputMethods === methods) inputMethods = null; };
              }}
              onsend={handleSend}
              {sendFailure}
              {generationFailure}
              isRunning={session.agentTurnRunning}
              permissionMode={session.permissionMode}
              {canContinue}
              tokenUsage={session.tokenUsage ?? null}
              {contextUsagePlacement}
              onInterrupt={handleInterrupt}
              onContinue={handleContinue}
              {onCompact}
              {historyMessageEditMode}
              {onCancelHistoryMessageEdit}
              {queueManagementMode}
              {queuedConversationTurns}
              {onSelectQueuedConversationTurn}
              {onRemoveManagedQueuedConversationTurn}
              {onReorderQueuedConversationTurns}
              {onCancelQueueManagement}
              {workspaces}
              {newSessionIntent}
              {onNewSessionIntentChange}
            />
            {:else}
              <ConversationReadOnlyNotice />
            {/if}
          {/snippet}
        </ComposerDock>
      </div>
    {/if}
  </div>
</div>

<style>
  /* Svelte 在退场时设置 inert，反转时同步还原；只有退场层脱离布局。 */
  .interaction-swap-surface:global([inert]),
  [data-request-card]:global([inert]) {
    position: absolute;
    inset-inline: 0;
    bottom: 0;
  }

  [data-request-card]:global([inert]) {
    z-index: 0;
  }

  /* 整个请求区域退场时，不再展示上一张正在交接的卡片。 */
  .interaction-swap-surface:global([inert]) > [data-request-card]:global([inert]) {
    visibility: hidden;
  }
</style>

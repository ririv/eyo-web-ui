<script lang="ts">
  import { untrack } from 'svelte';
  import type { BridgeClient } from '$lib/appServer';
  import type { SessionStatePayload } from '$lib/types';
  import { createConversationScroll } from './conversationScroll.svelte';
  let {
    bridge = {} as BridgeClient,
    initialThreadId = null,
    history = false,
    distinctReadingAnchors = false,
    cachedTurnCount = 0,
  }: {
    bridge?: BridgeClient;
    initialThreadId?: string | null;
    history?: boolean;
    distinctReadingAnchors?: boolean;
    cachedTurnCount?: number;
  } = $props();
  let activeThreadId = $state(untrack(() => initialThreadId));

  let container = $state<HTMLDivElement>();
  let content = $state<HTMLDivElement>();
  let target: HTMLDivElement;

  let session = $state({
    sessionItem: { title: '测试会话' },
    turns: untrack(() => initialThreadId)
      ? Array.from({ length: untrack(() => cachedTurnCount) || 1 }, (_, i) => ({ id: String(i), items: [{}] }))
      : [],
    turnOverlays: {},
    runtimeRenderEvents: [],
    isLoading: false,
    agentTurnRunning: false,
    hasMoreHistory: untrack(() => history),
    historyCursor: untrack(() => history) ? 'older' : null,
  } as unknown as SessionStatePayload);

  function simulateStreamUpdate() {
    session.runtimeRenderEvents = [
      ...session.runtimeRenderEvents,
      {} as SessionStatePayload['runtimeRenderEvents'][number],
    ];
  }

  const conversationScroll = createConversationScroll({
    bridge: untrack(() => bridge),
    getActiveSessionId: () => activeThreadId,
    getSession: () => session,
    getInitialHistoryStatus: () => 'idle',
    getContainer: () => container,
    getContent: () => content,
    getBottomOverlayHeight: () => 0,
  });
</script>

<button onclick={() => (activeThreadId = 'a')}>会话 A</button>
<button onclick={() => (activeThreadId = 'b')}>会话 B</button>
<button onclick={conversationScroll.loadHistory}>历史</button>
<button onclick={() => session.turns.push({ ...session.turns.at(-1)!, id: 'new' })}>追加轮次</button>
<output data-testid="visible-turn-start">{conversationScroll.visibleTurnStart}</output>
<output data-testid="loading-history">{String(conversationScroll.isLoadingHistory)}</output>
<output data-testid="history-failure">{conversationScroll.historyFailure ?? ''}</output>
<output data-testid="restoring-position">{String(conversationScroll.pendingInitialScroll)}</output>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
  data-testid="container"
  role="region"
  aria-label="测试消息"
  bind:this={container}
  onscroll={conversationScroll.handleScroll}
  onpointerdown={conversationScroll.handlePointerDown}
  onkeydown={conversationScroll.handleKeyDown}
  tabindex="0"
  ontouchcancel={conversationScroll.handleTouchEnd}
  ontouchend={conversationScroll.handleTouchEnd}
  ontouchmove={conversationScroll.handleTouchMove}
  ontouchstart={conversationScroll.handleTouchStart}
  onwheel={conversationScroll.handleWheel}
>
  <div bind:this={content} data-testid="reading-anchor" data-reading-anchor={distinctReadingAnchors ? activeThreadId : 'test-turn'}>
    {#if cachedTurnCount}
      {#each session.turns.slice(conversationScroll.visibleTurnStart) as turn (turn.id)}
        <div data-reading-anchor={'turn:' + turn.id}></div>
      {/each}
    {/if}
    <div data-testid="target" bind:this={target}></div>
  </div>
</div>

<button type="button" aria-label="定位" onclick={() => conversationScroll.centerElement(target)}
  >定位</button
>
<button type="button" aria-label="到底部" onclick={conversationScroll.smoothScrollToBottom}
  >到底部</button
>
<button type="button" aria-label="流式更新" onclick={simulateStreamUpdate}>流式更新</button>
<button
  type="button"
  aria-label="保持位置更新"
  onclick={() => conversationScroll.preserveElementPosition(target, () => {}, 'local-update')}
  >保持位置更新</button
>
<button
  type="button"
  aria-label="展开过程"
  onclick={() => conversationScroll.preserveElementPosition(target, () => {}, 'disclosure-open')}
  >展开过程</button
>
<button
  type="button"
  aria-label="收起过程"
  onclick={() => conversationScroll.preserveElementPosition(target, () => {}, 'disclosure-close')}
  >收起过程</button
>
<button onclick={() => conversationScroll.preserveElementPosition(target, () => {}, 'history-edit-open')}
  >编辑历史消息</button
>
<button onclick={() => conversationScroll.preserveElementPosition(target, () => {}, 'history-edit-close')}
  >取消编辑</button
>
<output data-testid="show-bottom">{String(conversationScroll.showScrollToBottom)}</output>

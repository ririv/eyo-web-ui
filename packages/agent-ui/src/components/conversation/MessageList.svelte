<script lang="ts">
  import { onDestroy, tick, untrack, type Snippet } from 'svelte';
  import { Loader, ChevronUp } from '@lucide/svelte';
  import * as m from '../../paraglide/messages.js';
  import type { ChatRenderItem } from '../../model/index.js';
  import ChatRenderItemView from './ChatRenderItemView.svelte';
  import ConversationTurnView from './ConversationTurnView.svelte';
  import type { AgentTurnRunningStatus } from '../turn/agentTurnRunningStatus.js';
  import { createConversationFlowSections, lastConversationTurnKey, runningFooterPlacement } from './conversationTurns.js';
  import { createConversationSectionSlots } from './conversationSectionSlots.svelte.js';
  import AgentTurnFooter from '../agent-turn-footer/AgentTurnFooter.svelte';
  import type { PreserveElementPosition } from './preserveElementPosition.js';
  import { provideConversationInsertion } from './conversationInsertion.js';
  import { provideConversationThreadScope } from '../../host.js';

  let {
    items,
    threadId,
    running,
    activeTurnId,
    runningStatus,
    hasMoreHistory = false,
    isLoadingHistory = false,
    isRestoringPosition = false,
    updateMotion = 'live',
    onLoadHistory,
    editableTurnIds,
    editingTurnId = null,
    onEditUserMessage,
    onOpenThread,
    onPreserveElementPosition,
    children,
  }: {
    /** 要渲染的条目；是否隐藏某类条目（如独立展示的计划）由宿主决定。 */
    items: ChatRenderItem[];
    threadId: string;
    /** 当前是否有正在执行的智能体轮次，决定最后一轮的运行态与编辑可用性。 */
    running: boolean;
    activeTurnId: string | null;
    runningStatus: AgentTurnRunningStatus | null;
    hasMoreHistory?: boolean;
    isLoadingHistory?: boolean;
    isRestoringPosition?: boolean;
    updateMotion?: 'instant' | 'live';
    onLoadHistory?: () => void;
    /** 用户消息 id -> 可回退编辑的轮次 id；不在表中的用户消息不可编辑。 */
    editableTurnIds?: ReadonlyMap<string, string>;
    /** 正在编辑的轮次 id；其后的轮次会弱化显示。 */
    editingTurnId?: string | null;
    onEditUserMessage?: (beforeTurnId: string, content: string, bubble: HTMLElement) => void;
    onOpenThread: (threadId: string) => void;
    onPreserveElementPosition: PreserveElementPosition;
    /** 消息流之后、仍属于消息列表的内容，如排队中的用户消息。 */
    children?: Snippet;
  } = $props();

  const groupFlowSections = createConversationFlowSections();
  const flow = createConversationSectionSlots();
  // 会话快照随正文更新，但这些值只在界面语义变化时通知历史轮次。
  let listThreadId = $state('');
  let listRunning = $state(false);
  let activeTurnKey = $state<string | null>(null);
  let lastTurnKey = $state<string | null>(null);
  let borrowedFooterKey = $state<string | null>(null);
  const conversationScope = $derived({ threadId: listThreadId });
  provideConversationThreadScope(() => conversationScope);
  const insertion = provideConversationInsertion(() => updateMotion);
  onDestroy(insertion.cancelMotion);
  $effect.pre(() => {
    if (updateMotion === 'instant') insertion.cancelMotion();
    const settle = insertion.update(threadId, items, updateMotion === 'instant' || isLoadingHistory || isRestoringPosition);
    if (settle) void tick().then(() => { if (updateMotion === 'live') settle(); });
  });
  let flowSections = $derived(groupFlowSections(items));
  const footerPlacement = $derived(runningFooterPlacement(flowSections, runningStatus ? activeTurnKey : null));
  $effect.pre(() => {
    const id = threadId;
    const sections = flowSections;
    untrack(() => flow.update(id, sections));
    listThreadId = id;
    listRunning = running;
    activeTurnKey = !running ? null : activeTurnId === null ? 'pending-running-turn' : `turn:${activeTurnId}`;
    lastTurnKey = lastConversationTurnKey(sections);
  });
  $effect.pre(() => {
    const placement = footerPlacement;
    borrowedFooterKey = placement.type === 'borrowed' ? placement.key : null;
  });
  let editingSectionIndex = $derived.by(() => {
    if (editingTurnId === null || !editableTurnIds) return -1;
    return flowSections.findIndex(
      (section) =>
        section.type === 'turn' &&
        section.origin.type === 'user' &&
        editableTurnIds.get(section.origin.turn.entry.item.data.id) === editingTurnId,
    );
  });
</script>

{#if hasMoreHistory && onLoadHistory}
  <div class="flex justify-center py-2">
    <button
      class="flex items-center gap-1 text-xs text-text-muted transition-colors hover:text-accent"
      onclick={onLoadHistory}
      disabled={isLoadingHistory}
    >
      {#if isLoadingHistory}
        <Loader size={12} class="animate-spin" />
        {m.chat_loading()}
      {:else}
        <ChevronUp size={12} />
        {m.chat_load_older()}
      {/if}
    </button>
  </div>
{/if}

<!-- 轮次键只在同一会话内复用。切会话时卸载整棵旧消息树，不走逐行退场。 -->
{#key listThreadId}
  <div class="chat-flow-sections w-full min-w-0">
    {#each flow.slots as slot, sectionIndex (slot.key)}
      {@const section = slot.section}
      {#if section.type === 'standalone'}
        <div
          data-reading-anchor={section.key}
          class="chat-flow-section w-full min-w-0 transition-opacity duration-200"
          class:pointer-events-none={editingSectionIndex >= 0 && sectionIndex > editingSectionIndex}
          class:opacity-35={editingSectionIndex >= 0 && sectionIndex > editingSectionIndex}
        >
          <ChatRenderItemView item={section.entry.item} {onOpenThread} {onPreserveElementPosition} />
        </div>
      {:else}
        {@const input = section.origin.type === 'user' ? section.origin.turn.entry.item.data : null}
        {@const beforeTurnId = !listRunning && input ? editableTurnIds?.get(input.id) : undefined}
        <ConversationTurnView
          turn={section}
          threadId={listThreadId}
          active={section.key === activeTurnKey}
          hasPreviousSection={sectionIndex > 0}
          keepFooterVisible={section.key === lastTurnKey}
          runningStatus={section.key === activeTurnKey ? runningStatus : null}
          borrowedRunningStatus={section.key === borrowedFooterKey ? runningStatus : null}
          {onOpenThread}
          {onPreserveElementPosition}
          isEditing={sectionIndex === editingSectionIndex}
          isReplaced={editingSectionIndex >= 0 && sectionIndex > editingSectionIndex}
          onEdit={input && !input.imageUrls?.length && beforeTurnId && onEditUserMessage
            ? (bubble) => onEditUserMessage(beforeTurnId, input.content, bubble)
            : undefined}
        />
      {/if}
    {/each}

    {#if footerPlacement.type === 'empty' || footerPlacement.type === 'hidden'}
      <!-- 停止空轮次时只让底栏自身收起；有正文后改用新轮次自己的底栏。 -->
      <div class="chat-flow-section chat-flow-section-status-only chat-flow-section-no-agent-content">
        <AgentTurnFooter
          state={footerPlacement.type === 'empty' && runningStatus ? { type: 'running', status: runningStatus } : { type: 'hidden' }}
          spacing={flowSections.length ? 'existing' : 'none'}
        />
      </div>
    {/if}
  </div>

  {@render children?.()}
{/key}

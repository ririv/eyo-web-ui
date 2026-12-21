<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { slide } from 'svelte/transition';
  import type { ConversationTurn } from './conversationTurns.js';
  import AgentTurnView from '../turn/AgentTurnView.svelte';
  import UserTurnView from '../turn/UserTurnView.svelte';
  import ChatRenderItemView from './ChatRenderItemView.svelte';
  import ConversationDivider from './ConversationDivider.svelte';
  import type { AgentTurnRunningStatus } from '../turn/agentTurnRunningStatus.js';
  import * as m from '../../paraglide/messages.js';
  import type { PreserveElementPosition } from './preserveElementPosition.js';

  let {
    turn,
    threadId,
    active = false,
    hasPreviousSection = false,
    keepFooterVisible,
    runningStatus,
    borrowedRunningStatus = null,
    onEdit,
    isEditing = false,
    isReplaced = false,
    onOpenThread,
    onPreserveElementPosition,
  }: {
    turn: ConversationTurn;
    threadId: string;
    active?: boolean;
    hasPreviousSection?: boolean;
    keepFooterVisible: boolean;
    runningStatus: AgentTurnRunningStatus | null;
    borrowedRunningStatus?: AgentTurnRunningStatus | null;
    onEdit?: (bubble: HTMLElement) => void;
    isEditing?: boolean;
    isReplaced?: boolean;
    onOpenThread: (threadId: string) => void;
    onPreserveElementPosition: PreserveElementPosition;
  } = $props();

  const editSlide = $derived({ duration: prefersReducedMotion.current ? 0 : 180, easing: cubicOut });
  const hasOrigin = $derived(turn.origin.type !== 'withoutPrompt');
  const hasAgentContent = $derived(turn.agentTurn.entries.length > 0);
  const showAgentContent = $derived(hasAgentContent || (active && runningStatus !== null));
  const leadingRunningSpace = $derived(!hasAgentContent && (hasOrigin || hasPreviousSection));
</script>

<div
  data-reading-anchor={turn.key}
  class="chat-flow-section w-full min-w-0 transition-opacity duration-200"
  class:chat-flow-section-no-agent-content={!hasAgentContent}
  class:pointer-events-none={isReplaced}
  class:opacity-35={isReplaced}
>
  {#if turn.origin.type === 'user'}
    <UserTurnView turn={turn.origin.turn} {onOpenThread} {onEdit} {isEditing} />
  {:else if turn.origin.type === 'conversation'}
    <ChatRenderItemView item={turn.origin.item} {onOpenThread} />
  {/if}

  {#if hasOrigin || showAgentContent}
    <!-- 提示和回复必须共用一个消息流布局项。若把提示作为独立项，外层 flex gap
         会在动画首尾瞬间增减。有提问的轮次保留容器，才可在还没回复就停止时只收起底栏。 -->
    <div class="flow-root min-w-0">
      {#if isEditing && showAgentContent}
        <div class="flow-root" transition:slide={editSlide}>
          <ConversationDivider
            class="mt-3 mb-[calc(0.75rem+var(--chat-flow-gap))]"
            label={m.chat_edit_replaces_following()}
          />
        </div>
      {/if}
      <div
        class="transition-opacity duration-200"
        class:pointer-events-none={isEditing}
        class:opacity-35={isEditing}
      >
        <AgentTurnView
          turn={turn.agentTurn}
          turnKey={turn.key}
          {threadId}
          {active}
          {keepFooterVisible}
          {runningStatus}
          {borrowedRunningStatus}
          {leadingRunningSpace}
          {onOpenThread}
          {onPreserveElementPosition}
        />
      </div>
    </div>
  {/if}
</div>

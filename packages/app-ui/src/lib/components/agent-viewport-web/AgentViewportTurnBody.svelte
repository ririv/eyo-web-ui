<script lang="ts">
  import {
    provideConversationDisclosure,
    ChatRenderItemView,
    AgentTurnContent,
    agentTurnContentLayout,
    conversationFlowSections,
    lastConversationTurn,
    type PreserveElementPosition,
  } from '@ririv/agent-ui';
  import type { SessionStatePayload } from '$lib/types';
  import { renderItemsFromSession } from '$lib/appServer/runtime/session-turns';
  import { withCollabAgentNames } from '$lib/navigation/collabAgentNames';
  import { serverRetryStore } from '$lib/stores/serverRetryStore.svelte';
  import { activeTurnRunningStatus } from '$lib/appServer/runtime/agentTurnStatus';
  provideConversationDisclosure();
  let {
    threadId,
    session,
    sessions,
    onOpenThread,
  }: {
    threadId: string;
    session: SessionStatePayload;
    sessions: Record<string, SessionStatePayload>;
    onOpenThread: (threadId: string) => void;
  } = $props();
  const renderItems = $derived(
    withCollabAgentNames(renderItemsFromSession(session), sessions),
  );
  const currentTurn = $derived(lastConversationTurn(conversationFlowSections(renderItems)));
  const runningStatus = $derived(activeTurnRunningStatus(session, serverRetryStore.signal));
  const preserve: PreserveElementPosition = (_element, update) => update();
</script>

<div class="h-full min-h-0 w-full overflow-y-auto overscroll-contain p-4" data-native-floating-body>
  {#if currentTurn}
    {#if currentTurn.origin.type === 'user'}
      <div class="mb-4"><ChatRenderItemView item={currentTurn.origin.turn.entry.item} {onOpenThread} /></div>
    {:else if currentTurn.origin.type === 'conversation'}
      <div class="mb-4"><ChatRenderItemView item={currentTurn.origin.item} {onOpenThread} /></div>
    {/if}
    <AgentTurnContent
      turn={currentTurn.agentTurn}
      contentLayout={agentTurnContentLayout(
        currentTurn.agentTurn.entries,
        !session.agentTurnRunning,
      )}
      turnKey={currentTurn.key}
      {threadId}
      active={session.agentTurnRunning}
      {runningStatus}
      {onOpenThread}
      onPreserveElementPosition={preserve}
    />
  {/if}
</div>

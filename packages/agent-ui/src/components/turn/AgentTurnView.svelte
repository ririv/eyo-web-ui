<script lang="ts">
  import { agentTurnContentLayout, type AgentTurn } from '../conversation/conversationTurns.js';
  import type { AgentTurnRunningStatus } from './agentTurnRunningStatus.js';
  import AgentTurnContent from './AgentTurnContent.svelte';
  import type { PreserveElementPosition } from '../conversation/preserveElementPosition.js';

  let {
    turn,
    turnKey,
    threadId,
    active = false,
    keepFooterVisible,
    runningStatus,
    borrowedRunningStatus,
    leadingRunningSpace,
    onOpenThread,
    onPreserveElementPosition,
  }: {
    turn: AgentTurn;
    turnKey: string;
    threadId: string;
    active?: boolean;
    keepFooterVisible: boolean;
    runningStatus: AgentTurnRunningStatus | null;
    borrowedRunningStatus: AgentTurnRunningStatus | null;
    leadingRunningSpace: boolean;
    onOpenThread: (threadId: string) => void;
    onPreserveElementPosition: PreserveElementPosition;
  } = $props();

  const contentLayout = $derived(agentTurnContentLayout(turn.entries, !active));
</script>

<div class="chat-agent-turn group/agent-turn w-full min-w-0">
  <AgentTurnContent
    {turn}
    {contentLayout}
    {turnKey}
    {threadId}
    {active}
    {runningStatus}
    {borrowedRunningStatus}
    {leadingRunningSpace}
    completionControls={{ keepVisible: keepFooterVisible }}
    {onOpenThread}
    {onPreserveElementPosition}
  />
</div>

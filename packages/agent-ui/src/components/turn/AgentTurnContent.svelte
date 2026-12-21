<script lang="ts" module>
  const AGENT_TURN_MASK_ENABLED = false;
</script>

<script lang="ts">
  import type { AgentTurn, AgentTurnContentLayout } from '../conversation/conversationTurns.js';
  import type { AgentTurnRunningStatus } from './agentTurnRunningStatus.js';
  import AgentTurnFooter from '../agent-turn-footer/AgentTurnFooter.svelte';
  import TurnArtifacts from '../agent-turn-footer/TurnArtifacts.svelte';
  import type { AgentTurnFooterState } from '../agent-turn-footer/agentTurnFooter.js';
  import ChatRenderItemView from '../conversation/ChatRenderItemView.svelte';
  import CollapsibleContent from '../conversation/CollapsibleContent.svelte';
  import TurnActivityDisclosure from '../conversation/TurnActivityDisclosure.svelte';
  import type { PreserveElementPosition } from '../conversation/preserveElementPosition.js';
  import { conversationDisclosure } from '../conversation/conversationDisclosure.svelte';

  let {
    turn,
    contentLayout,
    turnKey,
    threadId,
    active = false,
    runningStatus,
    borrowedRunningStatus = null,
    leadingRunningSpace = false,
    completionControls,
    onOpenThread,
    onPreserveElementPosition,
  }: {
    turn: AgentTurn;
    contentLayout: AgentTurnContentLayout;
    turnKey: string;
    threadId: string;
    active?: boolean;
    runningStatus: AgentTurnRunningStatus | null;
    /** 只替换本轮底栏内容，不改变本轮的运行态或工作过程。 */
    borrowedRunningStatus?: AgentTurnRunningStatus | null;
    leadingRunningSpace?: boolean;
    completionControls?: { keepVisible: boolean };
    onOpenThread: (threadId: string) => void;
    onPreserveElementPosition: PreserveElementPosition;
  } = $props();

  const disclosures = conversationDisclosure();
  const disclosureKey = $derived(JSON.stringify([threadId, turnKey]));
  const activityExpanded = $derived(disclosures.has(disclosureKey));
  const canCollapse = $derived(contentLayout.process.type === 'collapsible');
  const hasContent = $derived(contentLayout.process.entries.length > 0 || contentLayout.type === 'withFinal');
  const footerState = $derived.by((): AgentTurnFooterState => {
    const status = active ? runningStatus : borrowedRunningStatus;
    if (status) return { type: 'running', status };
    if (!active && turn.footer && completionControls) {
      return {
        type: 'completed',
        footer: turn.footer,
        // 折叠时耗时已在工作过程标题中展示，页脚不重复显示。
        showDuration: !canCollapse,
        keepControlsVisible: completionControls.keepVisible,
      };
    }
    return { type: 'hidden' };
  });

  function toggleActivity(event: MouseEvent) {
    const wasOpen = activityExpanded;
    onPreserveElementPosition(
      event.currentTarget as HTMLElement,
      () => {
        if (wasOpen) disclosures.delete(disclosureKey);
        else disclosures.add(disclosureKey);
      },
      wasOpen ? 'disclosure-close' : 'disclosure-open',
    );
  }

  function entryKey(entry: AgentTurn['entries'][number]) {
    return `${entry.item.type}:${entry.item.data.id}`;
  }
</script>

{#snippet process(entries: AgentTurn['entries'])}
  <div class="chat-agent-turn-process flex w-full min-w-0 flex-col" data-conversation-push-track>
    {#each entries as entry (entryKey(entry))}
      <ChatRenderItemView item={entry.item} {onOpenThread} {onPreserveElementPosition} />
    {/each}
  </div>
{/snippet}

{#snippet finalReply(entry: AgentTurn['entries'][number])}
  <div class="chat-agent-turn-final w-full min-w-0">
    <ChatRenderItemView item={entry.item} {onOpenThread} {onPreserveElementPosition} />
  </div>
{/snippet}

<div
  class="chat-agent-turn-content w-full min-w-0 {AGENT_TURN_MASK_ENABLED
    ? 'rounded-lg bg-[var(--color-chat-agent-turn-mask)]'
    : ''}"
>
  {#key disclosureKey}
    {#if hasContent}
      <div class="flex w-full min-w-0 flex-col">
        {#if canCollapse}
          <div class="mb-1 flex flex-col">
            <TurnActivityDisclosure
              expanded={activityExpanded}
              durationMs={turn.footer?.durationMs ?? null}
              onclick={toggleActivity}
            />
          </div>
        {/if}
        {#if contentLayout.process.entries.length > 0}
          <!-- 运行结束只更新 open，不换掉过程节点；过程与间距一起收起，最终回复不参与。 -->
          <CollapsibleContent
            open={!canCollapse || activityExpanded}
            class="w-full min-w-0"
            contentClass={contentLayout.type === 'withFinal'
              ? 'w-full min-w-0 pb-[var(--chat-flow-gap)]'
              : 'w-full min-w-0'}
          >
            {@render process(contentLayout.process.entries)}
          </CollapsibleContent>
        {/if}
        {#if contentLayout.type === 'withFinal'}
          {@render finalReply(contentLayout.finalEntry)}
        {/if}
      </div>
    {/if}
  {/key}
  {#if !active && completionControls && turn.footer && turn.footer.artifacts.length > 0}
    <!-- 产物属于这一轮，不随借用的操作槽切换。 -->
    <div class="pt-[var(--chat-flow-gap)]">
      <TurnArtifacts artifacts={turn.footer.artifacts} />
    </div>
  {/if}
  <AgentTurnFooter
    state={footerState}
    spacing={hasContent ? 'opening' : leadingRunningSpace ? 'existing' : 'none'}
  />
</div>

<script lang="ts">
  import {
    MessageCircle,
    MessageCircleCheck,
    MessageCircleQuestionMark,
    MessageCircleX,
    CircleMinus,
  } from '@lucide/svelte';
  import type { RequestUserInputItem } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import AgentEventMetaBadge from './attachments/AgentEventMetaBadge.svelte';
  import { AGENT_EVENT_ICON_CLASS, AGENT_EVENT_ICON_SIZE } from './styles.js';

  let {
    data,
    expanded,
    lineClass,
    onToggle,
  }: {
    data: RequestUserInputItem;
    expanded: boolean;
    lineClass: string;
    onToggle: (event: MouseEvent) => void;
  } = $props();
</script>

<AgentEventRow {expanded} showContent={expanded} onclick={onToggle} {lineClass}>
  {#snippet icon()}
    {#if data.state.type === 'answered'}
      <MessageCircleCheck size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.question} />
    {:else if data.state.type === 'cancelled'}
      <MessageCircleX size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.question} />
    {:else if data.state.type === 'resolved'}
      <MessageCircle size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.question} />
    {:else}
      <MessageCircleQuestionMark
        size={AGENT_EVENT_ICON_SIZE}
        class={AGENT_EVENT_ICON_CLASS.question}
      />
    {/if}
  {/snippet}
  {#snippet title()}
    {#if data.questions.length > 0}
      <ToolCallTitle name={m.chat_request_user_input()}>
        {#snippet detail()}
          <span class="block truncate">
            {m.chat_request_user_input_count({ count: data.questions.length })}
          </span>
        {/snippet}
      </ToolCallTitle>
    {:else}
      <ToolCallTitle name={m.chat_request_user_input()} />
    {/if}
  {/snippet}
  {#snippet extraBadge()}
    {#if data.state.type === 'resolved'}
      <AgentEventMetaBadge label={m.chat_request_user_input_resolved()}>
        <CircleMinus size={AGENT_EVENT_ICON_SIZE} class="text-[var(--color-chat-event-meta)]" />
      </AgentEventMetaBadge>
    {/if}
  {/snippet}
  <div class="space-y-3 pb-1">
    {#each data.questions as question (question.id)}
      <div class="space-y-1">
        <div class="text-[12px] font-semibold text-[var(--color-chat-event-detail)]">
          {question.header}
        </div>
        {#if data.questions.length > 1}
          <div class="text-[12px] text-[var(--color-chat-event-title)]">{question.question}</div>
        {/if}
      </div>
    {/each}
  </div>
</AgentEventRow>

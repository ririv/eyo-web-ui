<script lang="ts">
  import { Bot, ChevronRight, Gauge } from '@lucide/svelte';
  import { SvgIcon } from '@ririv/icons';
  import { Badge, NEUTRAL_PILL_BADGE_SURFACE_CLASS } from '@ririv/shared-kit-svelte';
  import type { CollabToolCall, SubAgentActivityKind } from '../../model/index.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import {
    AGENT_EVENT_DETAIL_TEXT_CLASS,
    AGENT_EVENT_ICON_CLASS,
    AGENT_EVENT_ICON_SIZE,
  } from './styles.js';
  import * as m from '../../paraglide/messages.js';

  let { data, expanded, lineClass, onToggle, onOpenThread }: {
    data: CollabToolCall;
    expanded: boolean;
    lineClass: string;
    onToggle: (event: MouseEvent) => void;
    onOpenThread?: (threadId: string) => void;
  } = $props();

  const activity = $derived(data.kind === 'activity' ? data : null);
  const hasDetails = $derived(Boolean(activity?.model || activity?.reasoningEffort));
  const canOpen = $derived(activity?.agentName != null && onOpenThread !== undefined);
  const configBadgeClass = [NEUTRAL_PILL_BADGE_SURFACE_CLASS, 'max-w-full gap-1 text-xs font-medium'];

  function activityTitle(kind: SubAgentActivityKind) {
    switch (kind) {
      case 'started': return m.msg_agent_started();
      case 'interacted': return m.msg_agent_interacted();
      case 'interrupted': return m.msg_agent_interrupted();
      case 'completed': return m.msg_agent_status_completed();
    }
  }

  function select(event: MouseEvent) {
    if (activity && canOpen && (!hasDetails ||
        (event.target instanceof Element && event.target.closest('[data-open-agent]')))) {
      onOpenThread?.(activity.agentThreadId);
    } else if (hasDetails) {
      onToggle(event);
    }
  }
</script>

<AgentEventRow
  {expanded}
  guardianReview={data.guardianReview}
  showContent={hasDetails && expanded}
  interactive={hasDetails || canOpen}
  showChevron={hasDetails}
  onclick={select}
  {lineClass}
>
  {#snippet icon()}
    <Bot size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.collab} />
  {/snippet}
  {#snippet title()}
    <ToolCallTitle name={activity ? activityTitle(activity.activity) : m.msg_agent_wait()}>
      {#snippet detail()}
        {#if activity?.agentName}
          <span
            class="flex min-w-0 items-center gap-0.5 {canOpen ? 'text-accent/[0.82] hover:text-accent' : ''}"
            data-open-agent={canOpen ? '' : undefined}
          >
            <span class="block min-w-0 truncate">{activity.agentName}</span>
            {#if canOpen}<ChevronRight size={AGENT_EVENT_ICON_SIZE} class="shrink-0" />{/if}
          </span>
        {/if}
      {/snippet}
    </ToolCallTitle>
  {/snippet}
  {#if activity && hasDetails}
    <div class="flex flex-wrap items-center gap-1.5 pb-1 {AGENT_EVENT_DETAIL_TEXT_CLASS}" data-subagent-config>
      {#if activity.model}
        <Badge class={configBadgeClass}>
          {#if activity.modelProviderIcon?.type === 'mask'}
            <SvgIcon src={activity.modelProviderIcon.src} size={12} />
          {:else if activity.modelProviderIcon?.type === 'image'}
            <img src={activity.modelProviderIcon.src} width="12" height="12" class="shrink-0" alt="" aria-hidden="true" />
          {/if}
          {activity.model}
        </Badge>
      {/if}
      {#if activity.reasoningEffort}
        <Badge class={configBadgeClass}>
          <Gauge size={12} class="shrink-0" aria-hidden="true" />
          <span class="sr-only">{m.msg_agent_reasoning_effort()}：</span>{activity.reasoningEffort}
        </Badge>
      {/if}
    </div>
  {/if}
</AgentEventRow>

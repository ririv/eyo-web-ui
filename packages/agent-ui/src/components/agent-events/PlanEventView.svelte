<script lang="ts">
  import { Check, Circle, CircleDot, ListTodo } from '@lucide/svelte';
  import { PlanStepStatus, type PlanUpdate } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import {
    AGENT_EVENT_DETAIL_TEXT_CLASS,
    AGENT_EVENT_ICON_CLASS,
    AGENT_EVENT_ICON_SIZE,
  } from './styles.js';

  let {
    data,
    expanded,
    lineClass,
    onToggle,
  }: {
    data: PlanUpdate;
    expanded: boolean;
    lineClass: string;
    onToggle: (event: MouseEvent) => void;
  } = $props();
</script>

<AgentEventRow {expanded} showContent={expanded} onclick={onToggle} {lineClass}>
  {#snippet icon()}
    <ListTodo size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.plan} />
  {/snippet}
  {#snippet title()}
    {#if data.explanation}
      <ToolCallTitle name={m.msg_plan_update()} title={data.explanation}>
        {#snippet detail()}
          <span class="block truncate">{data.explanation}</span>
        {/snippet}
      </ToolCallTitle>
    {:else}
      <ToolCallTitle name={m.msg_plan_update()} />
    {/if}
  {/snippet}
  <div class="flex flex-col gap-1 pb-1">
    {#each data.steps as step (`${step.status}:${step.text}`)}
      <div class="flex min-w-0 items-start gap-2 py-0.5">
        <span
          class="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center {AGENT_EVENT_ICON_CLASS.plan}"
        >
          {#if step.status === PlanStepStatus.Completed}
            <Check size={14} strokeWidth={2} aria-label={m.msg_plan_status_completed()} />
          {:else if step.status === PlanStepStatus.InProgress}
            <CircleDot size={13} strokeWidth={1.8} aria-label={m.msg_plan_status_in_progress()} />
          {:else}
            <Circle size={12} strokeWidth={1.5} aria-label={m.msg_plan_status_pending()} />
          {/if}
        </span>
        <span
          class="min-w-0 {AGENT_EVENT_DETAIL_TEXT_CLASS}
          {step.status === PlanStepStatus.Completed ? 'line-through opacity-60' : ''}"
        >
          {step.text}
        </span>
      </div>
    {/each}
  </div>
</AgentEventRow>

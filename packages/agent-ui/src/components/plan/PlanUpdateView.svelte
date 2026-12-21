<script lang="ts">
  import { PlanStepStatus, type PlanUpdate } from '../../model/index.js';
  import { Check, ListTodo } from '@lucide/svelte';
  import * as m from '../../paraglide/messages.js';

  let {
    data,
    minimal = false,
    showHeader = true,
  }: {
    data: PlanUpdate;
    minimal?: boolean;
    /** 宿主已展示计划标题时，只渲染计划内容。 */
    showHeader?: boolean;
  } = $props();
</script>

<div
  class="flex w-full flex-col overflow-hidden
  {minimal ? '' : 'rounded-xl border border-border-primary bg-bg-primary'}"
>
  {#if showHeader}
    <div class="flex items-center gap-2 px-4 pt-3 pb-1.5">
      <ListTodo size={16} class="text-accent" />
      <span class="text-xs font-bold tracking-wider text-accent uppercase">
        {m.msg_plan_title()}
      </span>
    </div>
  {/if}

  <!-- Original Title/Explanation -->
  {#if data.explanation}
    <div class="px-4 pt-0 pb-1">
      <p class="text-sm leading-snug font-normal text-text-secondary">
        {data.explanation}
      </p>
    </div>
  {/if}

  <!-- Steps List -->
  <div class="space-y-2 px-4 pt-1 pb-4">
    {#each data.steps as step (step.text)}
      <div class="flex items-start gap-3">
        <div class="mt-1 flex h-3.5 w-3.5 flex-shrink-0 items-center justify-center">
          {#if step.status === PlanStepStatus.Completed}
            <span
              class="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-accent text-white opacity-50"
            >
              <Check size={10} strokeWidth={3} aria-hidden="true" />
            </span>
          {:else if step.status === PlanStepStatus.InProgress}
            <span
              aria-hidden="true"
              class="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-accent border-t-transparent"
            ></span>
          {:else}
            <span
              aria-hidden="true"
              class="h-3.5 w-3.5 rounded-full border border-dashed border-accent"
            ></span>
          {/if}
        </div>
        <span
          class="text-sm leading-relaxed {step.status === PlanStepStatus.InProgress
            ? 'font-medium text-accent'
            : step.status === PlanStepStatus.Completed
              ? 'text-text-muted line-through'
              : 'text-text-tertiary'}"
        >
          {step.text}
        </span>
      </div>
    {/each}
  </div>
</div>

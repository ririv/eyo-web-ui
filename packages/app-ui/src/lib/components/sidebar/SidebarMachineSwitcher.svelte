<script lang="ts">
  import { Check, ChevronDown, Layers } from '@lucide/svelte';
  import { APP_INTERACTIVE_TRANSITION_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import DotGridLoader from '../controls/DotGridLoader.svelte';
  import ExecutionDeviceIcon from '../execution/ExecutionDeviceIcon.svelte';
  import type { ExecutionEnvironment } from '$lib/executionProviders/executionEnvironment';
  import SidebarMenuPopover from './SidebarMenuPopover.svelte';
  import { sidebarReveal } from './sidebarReveal';
  import type {
    SidebarAttentionStatus,
    SidebarMachineOption,
    SidebarMachineSelection,
  } from './sidebarWorkspaceGroups.svelte';
  import {
    SIDEBAR_ACTION_SLOT_CLASS,
    SIDEBAR_CONTENT_INSET_CLASS,
    SIDEBAR_LEADING_SLOT_CLASS,
    SIDEBAR_LEADING_TEXT_GAP_CLASS,
    SIDEBAR_MENU_ITEM_CLASS,
    SIDEBAR_TASK_FOREGROUND_CLASS,
  } from './sidebarTaskStyles';

  let {
    machines,
    selection,
    hiddenStatuses,
    onSelect,
  }: {
    machines: SidebarMachineOption[];
    selection: SidebarMachineSelection;
    /** 未选中设备里等待处理的任务，显示在触发器上。 */
    hiddenStatuses: SidebarAttentionStatus[];
    onSelect: (selection: SidebarMachineSelection) => void;
  } = $props();

  let isOpen = $state(false);
  let triggerElement = $state<HTMLButtonElement>();

  const selected = $derived(machines.find((machine) => machine.id === selection));
  const options = $derived([
    { id: 'all' as const, environment: undefined, platformOs: undefined, label: m.sidebar_machine_all(), statuses: [] },
    ...machines,
  ]);

  function choose(next: SidebarMachineSelection) {
    onSelect(next);
    isOpen = false;
  }
</script>

{#snippet machineIcon(environment: ExecutionEnvironment | undefined, platformOs?: string)}
  {#if environment === undefined}
    <Layers size={16} class="shrink-0" />
  {:else}
    <ExecutionDeviceIcon {environment} {platformOs} size={16} />
  {/if}
{/snippet}

{#snippet statusMarks(statuses: SidebarAttentionStatus[])}
  {#each statuses as status (status)}
    {#if status === 'pending'}
      <span class="size-1.5 shrink-0 rounded-full bg-(--color-task-pending)"></span>
    {:else if status === 'running'}
      <DotGridLoader class="shrink-0 scale-75" />
    {:else}
      <span class="size-1.5 shrink-0 rounded-full bg-accent"></span>
    {/if}
  {/each}
{/snippet}

<!-- 设备切换独占一行，设备名有完整的宽度，不和「任务」标题行的操作抢空间。 -->
<div class="shrink-0 {SIDEBAR_CONTENT_INSET_CLASS} pb-1" transition:sidebarReveal>
  <button
    bind:this={triggerElement}
    type="button"
    class="flex h-8 w-full min-w-0 items-center rounded-control text-sm {SIDEBAR_TASK_FOREGROUND_CLASS} {APP_INTERACTIVE_TRANSITION_CLASS} hover:bg-surface-hover hover:text-text-secondary {isOpen
      ? 'bg-surface-hover text-text-secondary'
      : ''}"
    title={m.sidebar_machine_switch()}
    aria-haspopup="menu"
    aria-expanded={isOpen}
    onclick={() => (isOpen = !isOpen)}
  >
    <span class={SIDEBAR_LEADING_SLOT_CLASS}>{@render machineIcon(selected?.environment, selected?.platformOs)}</span>
    <span class="{SIDEBAR_LEADING_TEXT_GAP_CLASS} min-w-0 flex-1 truncate text-left">{selected?.label ?? m.sidebar_machine_all()}</span>
    {#if hiddenStatuses.length > 0}
      <span class="mx-2 flex shrink-0 items-center gap-1.5" aria-hidden="true">
        {@render statusMarks(hiddenStatuses)}
      </span>
    {/if}
    <span class={SIDEBAR_ACTION_SLOT_CLASS} aria-hidden="true"><ChevronDown size={14} /></span>
  </button>
</div>

<SidebarMenuPopover {isOpen} {triggerElement} onClose={() => (isOpen = false)} class="w-60 p-[var(--menu-inset)]">
  <div role="menu" aria-label={m.sidebar_machine_switch()}>
    {#each options as option (option.id)}
      {@const isSelected = option.id === selection}
      <button
        type="button"
        role="menuitemradio"
        aria-checked={isSelected}
        class="{SIDEBAR_MENU_ITEM_CLASS} {isSelected ? 'text-accent' : ''}"
        onclick={() => choose(option.id)}
      >
        {@render machineIcon(option.environment, option.platformOs)}
        <span class="min-w-0 flex-1 truncate text-left">{option.label}</span>
        <span class="flex shrink-0 items-center gap-1.5" aria-hidden="true">
          {@render statusMarks(option.statuses)}
        </span>
        <Check size={14} class="shrink-0 {isSelected ? '' : 'invisible'}" />
      </button>
    {/each}
  </div>
</SidebarMenuPopover>

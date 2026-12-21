<script lang="ts">
  import { getContext } from 'svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { NewSessionIntent, WorkspaceItem } from '$lib/types';
  import { Check, Folder, Plus, X } from '@lucide/svelte';
  import { AppListRow } from '@ririv/shared-kit-svelte';
  import ComposerSelect from './ComposerSelect.svelte';
  import ExecutionEnvironmentSelector from './ExecutionEnvironmentSelector.svelte';

  let {
    workspaces,
    newSessionIntent,
    onNewSessionIntentChange,
    onQuickCreateProject,
  }: {
    /** 全部工作区；按执行环境筛选在这里完成。 */
    workspaces: WorkspaceItem[];
    newSessionIntent: NewSessionIntent;
    onNewSessionIntentChange?: (intent: NewSessionIntent) => void;
    onQuickCreateProject?: () => void;
  } = $props();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  let open = $state(false);
  const environmentId = $derived(
    bridge.selectedExecutionEnvironment({ type: 'nextThread' })?.environmentId ?? null,
  );
  const availableProjects = $derived(workspaces.filter((project) => project.environmentId === environmentId));
  const selected = $derived(
    newSessionIntent.type === 'project'
      ? availableProjects.find((project) => project.id === newSessionIntent.projectId)
      : undefined,
  );

  function select(intent: NewSessionIntent) {
    open = false;
    onNewSessionIntentChange?.(intent);
  }

  function clearProject() {
    select({ type: 'default' });
  }
</script>

{#snippet clearIcon()}<X size={14} />{/snippet}

{#snippet selectionMark(checked: boolean)}
  <span class="block size-3.5" aria-hidden="true">
    {#if checked}<Check size={14} class="text-accent" />{/if}
  </span>
{/snippet}

<div class="mb-1 flex flex-wrap items-center gap-1 px-2">
  <ExecutionEnvironmentSelector />
  <ComposerSelect
    bind:isOpen={open}
    label={m.project_select()}
    valueLabel={selected?.name ?? m.project_none()}
    leadingAction={selected ? { label: m.project_none(), icon: clearIcon, onclick: clearProject } : undefined}
  >
    {#snippet icon()}<Folder size={14} class="shrink-0" />{/snippet}
    {#snippet children()}
      <div role="radiogroup" aria-label={m.project_select()}>
        {#each availableProjects as project (project.id)}
          {@const checked = selected?.id === project.id}
          <AppListRow class="app-list-row" role="radio" ariaChecked={checked}
            onclick={() => select({ type: 'project', projectId: project.id })}>
            {#snippet leading()}<Folder size={14} />{/snippet}
            <span class="truncate">{project.name}</span>
            {#snippet trailing()}{@render selectionMark(checked)}{/snippet}
          </AppListRow>
        {/each}
        {#if availableProjects.length > 0}
          <hr class="mx-2 my-1 border-0 border-t border-border-subtle" />
        {/if}
        {#if onQuickCreateProject}
          <AppListRow
            class="app-list-row"
            onclick={() => {
              open = false;
              onQuickCreateProject();
            }}
          >
            {#snippet leading()}<Plus size={14} />{/snippet}
            <span>{m.project_quick_create()}</span>
          </AppListRow>
        {/if}
        <AppListRow class="app-list-row" role="radio" ariaChecked={!selected}
          onclick={clearProject}>
          {#snippet leading()}{@render clearIcon()}{/snippet}
          <span>{m.project_none()}</span>
          {#snippet trailing()}{@render selectionMark(!selected)}{/snippet}
        </AppListRow>
      </div>
    {/snippet}
  </ComposerSelect>
</div>

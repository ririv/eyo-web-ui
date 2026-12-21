<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ChevronRight, MessagesSquare, MoreHorizontal, Plus } from '@lucide/svelte';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import type { LongPressDetail } from '@ririv/shared-kit';
  import { slide } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import type { SessionListItem } from '$lib/types';
  import { APP_INTERACTIVE_IDLE_CLASS, APP_INTERACTIVE_RADIUS_CLASS } from '$lib/styles/appControls';
  import type { MachineWorkspaceGroup } from '$lib/workspaces/projectGrouping';
  import * as m from '$lib/paraglide/messages.js';
  import ExecutionDeviceIcon from '../execution/ExecutionDeviceIcon.svelte';
  import ExecutionEnvironmentIcon from '../execution/ExecutionEnvironmentIcon.svelte';
  import PinnedIcon from './PinnedIcon.svelte';
  import SidebarFolderIcon from './SidebarFolderIcon.svelte';
  import SidebarRow from './SidebarRow.svelte';
  import type { SidebarTreeGroup } from './sidebarWorkspaceGroups.svelte';
  import {
    ICON_SIZE,
    SIDEBAR_ACTION_SLOT_CLASS,
    SIDEBAR_GROUP_TITLE_CLASS,
    SIDEBAR_LEADING_SLOT_CLASS,
    SIDEBAR_LEADING_TEXT_GAP_CLASS,
    SIDEBAR_SMALL_ICON_BUTTON_CLASS,
    SIDEBAR_TREE_ITEM_GAP_CLASS,
  } from './sidebarTaskStyles';

  let {
    groups,
    canHover,
    isWorkspaceGroupExpanded,
    toggleWorkspaceGroup,
    handleWorkspaceLongPress,
    handleNewSessionInWorkspace,
    toggleWorkspaceMenu,
    activeWorkspaceMenuId,
    sessionRows,
  }: {
    groups: SidebarTreeGroup[];
    canHover: boolean;
    isWorkspaceGroupExpanded: (id: string) => boolean;
    toggleWorkspaceGroup: (id: string) => void;
    handleWorkspaceLongPress: (detail: LongPressDetail, group: MachineWorkspaceGroup) => void;
    handleNewSessionInWorkspace: (event: Event, workspaceId: string) => void;
    toggleWorkspaceMenu: (workspaceId: string, triggerElement: HTMLElement) => void;
    activeWorkspaceMenuId: string | null;
    sessionRows: Snippet<[SessionListItem[]]>;
  } = $props();

  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const groupMotionDuration = $derived(reducedMotion.matches ? 0 : 200);
</script>

{#each groups as group (group.id)}
  {@const isExpanded = isWorkspaceGroupExpanded(group.id)}
  <div class="relative {SIDEBAR_TREE_ITEM_GAP_CLASS}">
    {#if group.type === 'workspace'}
      <SidebarRow
        label={group.title}
        description={group.remoteDevice === null
          ? group.workspace.path
          : `${group.remoteDevice.label} · ${group.workspace.path}`}
        expanded={isExpanded}
        onclick={() => toggleWorkspaceGroup(group.id)}
        onLongPress={(detail) => handleWorkspaceLongPress(detail, group)}
      >
        {#snippet leading()}
          <span class="inline-flex" data-sidebar-hint-trigger={group.remoteDevice?.indicator === 'visible' ? undefined : ''}>
            <SidebarFolderIcon expanded={isExpanded} size={ICON_SIZE} duration={groupMotionDuration} />
          </span>
        {/snippet}
        {#snippet hint()}
          <div class="px-2 py-0.5">
            {#if group.remoteDevice}
              <div class="flex items-center gap-1.5 font-medium">
                <ExecutionDeviceIcon
                  environment={group.remoteDevice.environment}
                  platformOs={group.remoteDevice.platformOs}
                  size={14}
                />
                <span>{group.remoteDevice.label}</span>
              </div>
            {/if}
            <div class="font-mono text-text-secondary">{group.workspace.path}</div>
          </div>
        {/snippet}
        <span class="flex min-w-0 items-center gap-1.5 select-none">
          <span class="truncate {SIDEBAR_GROUP_TITLE_CLASS}">{group.title}</span>
          {#if group.remoteDevice?.indicator === 'visible'}
            <span class="sidebar-machine-tag flex shrink-0 items-center text-text-tertiary" data-sidebar-hint-trigger>
              <ExecutionEnvironmentIcon environment={group.remoteDevice.environment} size={14} />
            </span>
          {/if}
        </span>
        {#snippet trailing()}
          {@const workspaceId = group.workspace.id}
          <div
            class="flex shrink-0 items-center gap-0.5 {canHover
              ? 'opacity-0 group-hover/sidebar-row:opacity-100 focus-within:opacity-100'
              : ''} transition-opacity"
          >
            {#if canHover}
              <button
                type="button"
                class={SIDEBAR_SMALL_ICON_BUTTON_CLASS}
                title={m.sidebar_workspace_more()}
                aria-haspopup="menu"
                aria-expanded={activeWorkspaceMenuId === workspaceId}
                onclick={(event) => {
                  event.stopPropagation();
                  toggleWorkspaceMenu(workspaceId, event.currentTarget);
                }}
              >
                <MoreHorizontal size={14} />
              </button>
            {/if}
            <button
              type="button"
              class={SIDEBAR_SMALL_ICON_BUTTON_CLASS}
              title={m.sidebar_new_chat()}
              onpointerdown={(event) => event.stopPropagation()}
              onclick={(event) => handleNewSessionInWorkspace(event, workspaceId)}
            >
              <Plus size={14} />
            </button>
          </div>
        {/snippet}
      </SidebarRow>
    {:else}
      {@const SectionIcon = group.type === 'pinned' ? PinnedIcon : MessagesSquare}
      <button
        type="button"
        class="sidebar-section-heading flex h-8 w-full items-center text-left text-sm text-text-secondary {APP_INTERACTIVE_RADIUS_CLASS} {APP_INTERACTIVE_IDLE_CLASS}"
        aria-expanded={isExpanded}
        onclick={() => toggleWorkspaceGroup(group.id)}
        title={group.title}
      >
        <span class={SIDEBAR_LEADING_SLOT_CLASS}><SectionIcon size={ICON_SIZE} /></span>
        <span class="{SIDEBAR_LEADING_TEXT_GAP_CLASS} min-w-0 truncate {SIDEBAR_GROUP_TITLE_CLASS}">{group.title}</span>
        <span
          class="sidebar-section-chevron ms-auto {SIDEBAR_ACTION_SLOT_CLASS}"
          style:transition-duration={`${groupMotionDuration}ms`}
          aria-hidden="true"
        >
          <ChevronRight size={12} />
        </span>
      </button>
    {/if}
    {#if isExpanded && group.sessions.length > 0}
      <div transition:slide={{ duration: groupMotionDuration, easing: cubicOut }} class="overflow-hidden">
        <div class={SIDEBAR_TREE_ITEM_GAP_CLASS}>
          {@render sessionRows(group.sessions)}
        </div>
      </div>
    {/if}
  </div>
{/each}

<style>
  .sidebar-section-chevron {
    transition-property: transform;
    transition-timing-function: cubic-bezier(0.33, 1, 0.68, 1);
  }

  .sidebar-section-heading[aria-expanded='true'] > .sidebar-section-chevron {
    transform: rotate(90deg);
  }
</style>

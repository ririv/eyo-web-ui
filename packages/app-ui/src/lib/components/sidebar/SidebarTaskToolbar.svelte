<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ArrowDownAz, ArrowUpAz, Check, ListTree, Rows3, Search, X } from '@lucide/svelte';
  import { SvgIcon, folderAddIconUrl, slidersIconUrl } from '@ririv/icons';
  import { SessionListView } from '$lib/types';
  import {
    APP_ICON_BUTTON_INTERACTION_CLASS,
    APP_ICON_BUTTON_SELECTED_CLASS,
    APP_INTERACTIVE_TRANSITION_CLASS,
  } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import SidebarMenuPopover from './SidebarMenuPopover.svelte';
  import SidebarSearchTabs from './SidebarSearchTabs.svelte';
  import type { SidebarSearch } from './sidebarSearch.svelte';
  import { sidebarTaskListViewport } from './sidebarTaskListViewport';
  import {
    ICON_SIZE,
    SIDEBAR_ACTION_SLOT_CLASS,
    SIDEBAR_ACTION_SLOT_INLINE_CLASS,
    SIDEBAR_CONTENT_INSET_CLASS,
    SIDEBAR_MENU_ITEM_CLASS,
    SIDEBAR_TASK_FOREGROUND_CLASS,
    SIDEBAR_TEXT_REVEAL_CLASS,
    SIDEBAR_TEXT_HIDDEN_CLASS,
    SIDEBAR_TEXT_REVEALED_CLASS,
  } from './sidebarTaskStyles';

  let {
    expanded,
    sessionListView,
    sortOrder,
    onSortOrderChange,
    onSessionListViewChange,
    onCreateWorkspace,
    search,
    compactSearchResults,
  }: {
    expanded: boolean;
    sessionListView: SessionListView;
    sortOrder: 'desc' | 'asc';
    onSortOrderChange: (order: 'desc' | 'asc') => void;
    onSessionListViewChange: (layout: SessionListView) => void;
    onCreateWorkspace: () => void;
    search: SidebarSearch;
    compactSearchResults: Snippet;
  } = $props();

  let isViewMenuOpen = $state(false);
  let viewMenuTriggerElement = $state<HTMLButtonElement>();

  const SIDEBAR_LIST_ROW_HEIGHT_CLASS = 'h-8';
  const SIDEBAR_LIST_HEADER_ROW_CLASS = `flex items-center ${SIDEBAR_CONTENT_INSET_CLASS} ${SIDEBAR_LIST_ROW_HEIGHT_CLASS} shrink-0 relative`;
  const SIDEBAR_ICON_BUTTON_CLASS = `${SIDEBAR_ACTION_SLOT_CLASS} ${APP_ICON_BUTTON_INTERACTION_CLASS} ${SIDEBAR_TASK_FOREGROUND_CLASS}`;
  const SIDEBAR_ICON_BUTTON_SELECTED_CLASS = `${SIDEBAR_ACTION_SLOT_CLASS} ${APP_ICON_BUTTON_SELECTED_CLASS}`;
  const SIDEBAR_MENU_ITEM_ACTIVE_CLASS = 'text-accent';

  let searchPlaceholder = $derived(
    search.state.kind !== 'open' || search.state.scope === 'title'
      ? m.sidebar_search_title_placeholder()
      : search.state.scope === 'messages'
        ? m.sidebar_search_messages_placeholder()
        : m.sidebar_search_placeholder(),
  );
</script>

<div class="{SIDEBAR_LIST_HEADER_ROW_CLASS} justify-between" onfocusout={search.handleFocusOut}>
  <div
    class="sidebar-task-toolbar flex h-full min-w-0 flex-1 items-center justify-between"
    inert={expanded && search.state.kind === 'open'}
  >
    <span
      class="{SIDEBAR_TEXT_REVEAL_CLASS} min-w-0 pl-2 text-xs font-bold tracking-wider whitespace-nowrap text-text-secondary {expanded
        ? SIDEBAR_TEXT_REVEALED_CLASS
        : SIDEBAR_TEXT_HIDDEN_CLASS}"
    >
      {m.sidebar_tasks()}
    </span>
    <div class="flex items-center space-x-0.5 {expanded ? '' : 'absolute left-2'}">
      {#if expanded}
        <button
          bind:this={search.triggerElement}
          class={SIDEBAR_ICON_BUTTON_CLASS}
          onclick={search.toggle}
          title={m.sidebar_search_sessions()}
          aria-expanded={search.state.kind === 'open'}
        ></button>
      {/if}
      <div class="relative {!expanded ? 'hidden' : ''}">
        <button
          bind:this={viewMenuTriggerElement}
          class={isViewMenuOpen ? SIDEBAR_ICON_BUTTON_SELECTED_CLASS : SIDEBAR_ICON_BUTTON_CLASS}
          onclick={() => (isViewMenuOpen = !isViewMenuOpen)}
          title={m.sidebar_view_options()}
        >
          <SvgIcon src={slidersIconUrl} size={16} />
        </button>
        <SidebarMenuPopover
          isOpen={isViewMenuOpen}
          triggerElement={viewMenuTriggerElement}
          onClose={() => (isViewMenuOpen = false)}
          class="w-48 p-[var(--menu-inset)]"
        >
          <div class="px-2 py-1.5 text-[10px] font-bold tracking-tight text-text-muted uppercase">
            {m.sidebar_display_mode()}
          </div>
          <button
            class="{SIDEBAR_MENU_ITEM_CLASS} {sessionListView === SessionListView.Tree
              ? SIDEBAR_MENU_ITEM_ACTIVE_CLASS
              : ''}"
            onclick={() => {
              onSessionListViewChange(SessionListView.Tree);
              isViewMenuOpen = false;
            }}
          >
            <ListTree size={16} /><span class="flex-1 text-left">{m.sidebar_tree_view()}</span>
            {#if sessionListView === SessionListView.Tree}<Check size={14} />{/if}
          </button>
          <button
            class="{SIDEBAR_MENU_ITEM_CLASS} {sessionListView === SessionListView.Flat
              ? SIDEBAR_MENU_ITEM_ACTIVE_CLASS
              : ''}"
            onclick={() => {
              onSessionListViewChange(SessionListView.Flat);
              isViewMenuOpen = false;
            }}
          >
            <Rows3 size={16} /><span class="flex-1 text-left">{m.sidebar_flat_view()}</span>
            {#if sessionListView === SessionListView.Flat}<Check size={14} />{/if}
          </button>
          <div class="my-1 h-px bg-border-subtle"></div>
          <div class="px-2 py-1.5 text-[10px] font-bold tracking-tight text-text-muted uppercase">
            {m.sidebar_sort_order()}
          </div>
          <button
            class="{SIDEBAR_MENU_ITEM_CLASS} {sortOrder === 'desc'
              ? SIDEBAR_MENU_ITEM_ACTIVE_CLASS
              : ''}"
            onclick={() => {
              onSortOrderChange('desc');
              isViewMenuOpen = false;
            }}
          >
            <ArrowDownAz size={16} /><span class="flex-1 text-left">{m.sidebar_newest_first()}</span
            >
            {#if sortOrder === 'desc'}<Check size={14} />{/if}
          </button>
          <button
            class="{SIDEBAR_MENU_ITEM_CLASS} {sortOrder === 'asc'
              ? SIDEBAR_MENU_ITEM_ACTIVE_CLASS
              : ''}"
            onclick={() => {
              onSortOrderChange('asc');
              isViewMenuOpen = false;
            }}
          >
            <ArrowUpAz size={16} /><span class="flex-1 text-left">{m.sidebar_oldest_first()}</span>
            {#if sortOrder === 'asc'}<Check size={14} />{/if}
          </button>
        </SidebarMenuPopover>
      </div>
      {#if expanded}
        <button
          class={SIDEBAR_ICON_BUTTON_CLASS}
          onclick={onCreateWorkspace}
          title={m.project_create()}
        >
          <SvgIcon src={folderAddIconUrl} size={ICON_SIZE} />
        </button>
      {:else}
        <button
          bind:this={search.triggerElement}
          class={search.state.kind === 'open'
            ? SIDEBAR_ICON_BUTTON_SELECTED_CLASS
            : SIDEBAR_ICON_BUTTON_CLASS}
          onclick={search.toggle}
          title={m.sidebar_search_sessions()}
        >
          <Search size={16} />
        </button>
      {/if}
    </div>
  </div>
  {#if expanded}
    <div
      bind:this={search.fieldElement}
      class="sidebar-inline-search absolute inset-x-2 inset-y-0.5 flex items-center pl-8"
      inert={search.state.kind !== 'open'}
    >
      <span
        class="sidebar-inline-search-icon pointer-events-none absolute inset-x-0 pl-2 text-text-tertiary"
        aria-hidden="true"
      >
        <Search size={16} />
      </span>
      <input
        bind:this={search.inputElement}
        data-ime-scope="sidebar"
        type="search"
        value={search.state.kind === 'open' ? search.state.query : ''}
        oninput={search.handleInput}
        oncompositionend={(event) => search.update(event.currentTarget.value)}
        onkeydown={(event) => {
          if (event.key === 'Escape' && !event.isComposing) void search.dismissInline();
        }}
        placeholder={searchPlaceholder}
        aria-label={m.sidebar_search_sessions()}
        class="sidebar-inline-search-content min-w-0 flex-1 bg-transparent text-base text-input-text outline-none placeholder:text-sm placeholder:text-input-placeholder md:text-sm"
      />
      <button
        type="button"
        class="sidebar-inline-search-content group/search-close {SIDEBAR_ACTION_SLOT_INLINE_CLASS} h-full rounded-full text-text-tertiary focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
        aria-label={m.common_close()}
        onclick={search.dismissInline}
      >
        <span
          class="pointer-events-none flex size-5 items-center justify-center rounded-full {APP_INTERACTIVE_TRANSITION_CLASS} group-hover/search-close:bg-surface-selected group-active/search-close:bg-surface-selected"
        >
          <X size={13} />
        </span>
      </button>
    </div>
  {/if}
</div>

{#if !expanded}
  <SidebarMenuPopover
    isOpen={search.state.kind === 'open'}
    triggerElement={search.triggerElement}
    onClose={search.close}
    side="right"
    align="start"
    class="w-72 p-2"
  >
    <div bind:this={search.fieldElement} class="flex min-h-0 flex-col gap-2">
      <div
        class="flex h-9 items-center gap-2 rounded-control border border-border-subtle bg-surface-base px-2"
      >
        <Search size={15} class="shrink-0 text-text-muted" />
        <input
          bind:this={search.inputElement}
          data-ime-scope="sidebar"
          type="search"
          value={search.state.kind === 'open' ? search.state.query : ''}
          oninput={search.handleInput}
          oncompositionend={(event) => search.update(event.currentTarget.value)}
          onkeydown={(event) => {
            if (event.key === 'Escape' && !event.isComposing) search.close();
          }}
          placeholder={searchPlaceholder}
          aria-label={m.sidebar_search_sessions()}
          class="min-w-0 flex-1 bg-transparent text-base text-input-text outline-none placeholder:text-sm placeholder:text-input-placeholder md:text-sm"
        />
      </div>
      {#if search.state.kind === 'open'}
        <SidebarSearchTabs scope={search.state.scope} onChange={search.selectScope} />
      {/if}
      <div
        use:sidebarTaskListViewport
        class="sidebar-task-list-popover scrollbar-hide overflow-y-auto"
      >
        {@render compactSearchResults()}
      </div>
    </div>
  </SidebarMenuPopover>
{/if}

<style>
  .sidebar-task-toolbar {
    transition: opacity var(--motion-fast) ease 70ms;
  }

  .sidebar-task-toolbar[inert] {
    opacity: 0;
    transition-delay: 0ms;
  }

  /* 收起时，裁切窗口和唯一的放大镜都停在工具栏搜索按钮上。 */
  .sidebar-inline-search {
    --search-button-center-from-right: calc(var(--spacing) * 21);
    --search-reveal-duration: 250ms;
    --search-reveal-easing: cubic-bezier(0.22, 1, 0.36, 1);
    clip-path: inset(0 round var(--radius-control));
    background-color: var(--color-surface-hover);
    transition:
      clip-path var(--search-reveal-duration) var(--search-reveal-easing),
      background-color var(--search-reveal-duration) ease;
  }

  .sidebar-inline-search[inert] {
    --search-reveal-duration: 190ms;
    clip-path: inset(
      0 calc(var(--search-button-center-from-right) - var(--spacing) * 4) 0
        calc(100% - var(--search-button-center-from-right) - var(--spacing) * 4) round
        var(--radius-control)
    );
    background-color: transparent;
  }

  .sidebar-inline-search-icon {
    transform: translateX(0);
    transition: transform var(--search-reveal-duration) var(--search-reveal-easing);
  }

  .sidebar-inline-search[inert] .sidebar-inline-search-icon {
    transform: translateX(calc(100% - var(--search-button-center-from-right) - var(--spacing) * 4));
  }

  .sidebar-inline-search-content {
    transition: opacity var(--motion-fast) ease 75ms;
  }

  .sidebar-inline-search[inert] .sidebar-inline-search-content {
    opacity: 0;
    transition: opacity 75ms ease;
  }

  @media (prefers-reduced-motion: reduce) {
    .sidebar-task-toolbar,
    .sidebar-inline-search,
    .sidebar-inline-search-icon,
    .sidebar-inline-search-content {
      transition: none;
    }
  }

  .sidebar-task-list-popover {
    --sidebar-task-list-cap: calc(var(--spacing) * 80);
    max-height: min(
      var(--sidebar-task-list-cap),
      var(--sidebar-task-list-available-height, var(--sidebar-task-list-cap))
    );
  }
</style>

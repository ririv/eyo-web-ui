<script lang="ts">
  import { getContext, onMount, tick } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { foregroundHover, type DragOptions, type LongPressDetail } from '@ririv/shared-kit';
  import { sidebarHierarchy } from '$lib/navigation/sidebarHierarchy';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import {
    SessionListView,
    type SessionOverviewIndex,
    type WorkspaceItem,
    type SessionListItem,
    type NewSessionIntent,
  } from '$lib/types';
  import Icons from '../controls/Icons.svelte';
  import DotGridLoader from '../controls/DotGridLoader.svelte';
  import { TerminalIcon } from '@ririv/agent-ui';
  import { Blocks, Settings as SettingsIcon, MoreHorizontal, PanelLeft, Pencil, Trash2 } from '@lucide/svelte';
  import { SvgIcon, newChatIconUrl } from '@ririv/icons';
  import { ActionMenu, AppTabs, useMediaQuery, type ActionMenuItem } from '@ririv/shared-kit-svelte';
  import { pendingSessionAction, sessionActionItems } from '$lib/navigation/sessionActions';
  import SessionActionSpinner from '$lib/components/controls/SessionActionSpinner.svelte';
  import {
    APP_INTERACTIVE_IDLE_CLASS,
    APP_INTERACTIVE_RADIUS_CLASS,
    APP_INTERACTIVE_SELECTED_CLASS,
    APP_INTERACTIVE_TRANSITION_CLASS,
    APP_HEADER_ROW_CLASS,
    APP_HEADER_NEUTRAL_FOREGROUND_CLASS,
    APP_PILL_TAB_CLASS,
  } from '$lib/styles/appControls';
  import { type MachineWorkspaceGroup } from '$lib/workspaces/projectGrouping';
  import { compareSessionRecency } from '$lib/appServer/runtime/session-recency';
  import { appView, AppViewType } from '$lib/stores/appState.svelte';
  import {
    EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY,
    type ExecutionEnvironmentService,
  } from '$lib/executionProviders/executionEnvironmentService';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import { SPLIT_LAYOUT_MEDIA_QUERY, type LayoutMode } from '$lib/viewport/layoutMode';
  import { sidebarTaskListViewport } from './sidebarTaskListViewport';
  import * as m from '$lib/paraglide/messages.js';
  import PinnedIcon from './PinnedIcon.svelte';
  import SidebarReferenceGuide from './SidebarReferenceGuide.svelte';
  import SidebarRow from './SidebarRow.svelte';
  import { useDismissLayer } from '@ririv/shared-kit-svelte';

  import SidebarDrawer from './SidebarDrawer.svelte';
  import SidebarTaskTree from './SidebarTaskTree.svelte';
  import type { ConversationRowStatus, ConversationStatuses } from '$lib/navigation/conversationStatuses.svelte';
  import { createSidebarWorkspaceGroups } from './sidebarWorkspaceGroups.svelte';
  import {
    ICON_SIZE,
    SIDEBAR_CONTENT_INSET_CLASS,
    SIDEBAR_LEADING_SLOT_CLASS,
    SIDEBAR_TASK_FOREGROUND_CLASS,
    SIDEBAR_SMALL_ICON_BUTTON_CLASS,
    SIDEBAR_MENU_ITEM_CLASS,
    SIDEBAR_TREE_ITEM_GAP_CLASS,
    SIDEBAR_TEXT_REVEAL_CLASS,
    SIDEBAR_TEXT_REVEALED_CLASS,
    SIDEBAR_TEXT_HIDDEN_CLASS,
  } from './sidebarTaskStyles';
  import SidebarTaskToolbar from './SidebarTaskToolbar.svelte';
  import SidebarSearchResults from './SidebarSearchResults.svelte';
  import SidebarSearchTabs from './SidebarSearchTabs.svelte';
  import SidebarMachineSwitcher from './SidebarMachineSwitcher.svelte';
  import { sessionFlip, trackSessionOffset } from './sidebarSessionFlip';
  import { createSidebarSearch } from './sidebarSearch.svelte';
  import { isMock } from '$lib/bridge/mockMode';
  import { mockSidebarDragGuide } from '$lib/components/debug/mockSidebarDragGuide.svelte';
  import { canActivateSidebarReferenceDrag, SIDEBAR_DRAG_SLOP } from './sidebarDrawerGesture';
  import {
    CONVERSATION_REFERENCE_DRAG_CONTEXT,
    type ConversationReferenceDrag,
  } from '$lib/navigation/conversationReferenceDrag.svelte';
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  type SidebarRowMenu =
    | { kind: 'closed' }
    | { kind: 'workspace'; workspaceId: string; triggerElement: HTMLElement }
    | { kind: 'session'; threadId: string; triggerElement: HTMLElement };
  let {
    activeSessionId,
    sessionListView,
    sessions,
    conversationStatuses,
    workspaces,
    showSidebar,
    closeSidebar,
    openSidebar,
    edgeGestureTarget,
    desktopSidebarOpen = $bindable(true),
    onOpenSession,
    onSessionListViewChange,
    onStartNewSession,
    onCreateWorkspace,
    onEditWorkspace,
    onRemoveWorkspace,
  }: {
    activeSessionId: string | null;
    sessionListView: SessionListView;
    sessions: SessionOverviewIndex;
    conversationStatuses: ConversationStatuses;
    workspaces: WorkspaceItem[];
    showSidebar: boolean;
    closeSidebar: () => void;
    openSidebar: () => void;
    edgeGestureTarget?: HTMLElement;
    desktopSidebarOpen?: boolean;
    onOpenSession: (id: string) => void;
    onSessionListViewChange: (layout: SessionListView) => void;
    onStartNewSession: (intent: NewSessionIntent) => void;
    onCreateWorkspace: () => void;
    onEditWorkspace: (id: string) => void;
    onRemoveWorkspace: (id: string) => void;
  } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const referenceDrag = getContext<ConversationReferenceDrag | undefined>(CONVERSATION_REFERENCE_DRAG_CONTEXT);
  const executionService = getContext<ExecutionEnvironmentService>(
    EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY,
  );
  const canHover = useMediaQuery('(hover: hover)');
  const coarsePointer = useMediaQuery('(pointer: coarse)');
  const isSplitLayout = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);
  const layoutMode: LayoutMode = $derived(isSplitLayout.matches ? 'split' : 'stacked');
  const REFERENCE_GUIDE_KEY = 'app.conversation-reference-drag-guide';
  let referenceGuide = $state<'hidden' | 'first-use' | 'preview'>('hidden');
  onMount(() => {
    if (referenceGuide === 'hidden' && localStorage.getItem(REFERENCE_GUIDE_KEY) !== 'dismissed') {
      referenceGuide = 'first-use';
    }
  });

  function dismissReferenceGuide() {
    if (referenceGuide === 'first-use') localStorage.setItem(REFERENCE_GUIDE_KEY, 'dismissed');
    referenceGuide = 'hidden';
    referenceDrag?.cancelPreview();
  }

  // 分栏布局下侧栏是常驻的，不占返回栈；只有移动端抽屉形态才需要返回键关闭。
  useDismissLayer(
    () => showSidebar && !isSplitLayout.matches,
    () => closeSidebar(),
  );

  function handleNewSession() {
    onStartNewSession({ type: 'default' });
    closeSidebar();
  }

  function handleNewSessionInWorkspace(event: Event, workspaceId: string) {
    event.stopPropagation();
    onStartNewSession({ type: 'project', projectId: workspaceId });
    closeSidebar();
  }

  function handleLoadSession(id: string) {
    closeRowMenu();
    search.close();
    if (activeSessionId !== id) onOpenSession(id);
    closeSidebar();
  }

  function handleSidebarToggle() {
    if (isSplitLayout.matches) {
      desktopSidebarOpen = !desktopSidebarOpen;
    } else {
      closeSidebar();
    }
  }

  let sortOrder = $state<'desc' | 'asc'>('desc');
  let sidebarElement = $state<HTMLElement>();
  let rowMenu = $state<SidebarRowMenu>({ kind: 'closed' });

  function openWorkspaceMenu(workspaceId: string, triggerElement: HTMLElement) {
    rowMenu = { kind: 'workspace', workspaceId, triggerElement };
  }

  function toggleWorkspaceMenu(workspaceId: string, triggerElement: HTMLElement) {
    if (rowMenu.kind === 'workspace' && rowMenu.workspaceId === workspaceId) closeRowMenu();
    else openWorkspaceMenu(workspaceId, triggerElement);
  }

  function openSessionMenu(threadId: string, triggerElement: HTMLElement) {
    rowMenu = { kind: 'session', threadId, triggerElement };
  }

  function closeRowMenu() {
    rowMenu = { kind: 'closed' };
  }

  function dragReference(session: SessionListItem): DragOptions | undefined {
    const controller = referenceDrag;
    if (!controller?.available || !session.title.trim()) return undefined;
    return {
      slop: SIDEBAR_DRAG_SLOP,
      canActivate: canActivateSidebarReferenceDrag,
      onStart: (event) => {
        if (!sidebarElement) return;
        event.preventDefault();
        closeRowMenu();
        controller.start(
          { threadId: session.threadId, title: session.title },
          event,
          sidebarElement.getBoundingClientRect(),
          layoutMode,
        );
      },
      onMove: (event) => controller.move(event),
      onEnd: (event) => {
        if (!controller.drop(event)) return;
        dismissReferenceGuide();
        closeSidebar();
      },
      onCancel: controller.cancel,
    };
  }

  function handleWorkspaceLongPress(detail: LongPressDetail, group: MachineWorkspaceGroup) {
    if (group.type !== 'workspace') return;
    openWorkspaceMenu(group.workspace.id, detail.target);
  }

  function handleRemoveWorkspace(workspaceId: string) {
    closeRowMenu();
    const project = getWorkspaceById(workspaceId);
    dialogStore.confirm({
      title: m.project_remove(),
      message: m.project_remove_confirm({ name: project.name }),
      confirmText: m.common_remove(),
      intent: 'danger',
      onConfirm: () => onRemoveWorkspace(workspaceId),
    });
  }

  function handleRenameWorkspace(workspaceId: string) {
    closeRowMenu();
    onEditWorkspace(workspaceId);
    closeSidebar();
  }

  function getWorkspaceById(id: string) {
    const workspace = workspaces.find((item) => item.id === id);
    if (!workspace) throw new Error(`工作区不存在：${id}`);
    return workspace;
  }

  let sortedSessions = $derived(
    Object.values(sessions)
      .map((s) => s.sessionItem)
      .sort((a, b) => compareSessionRecency(a, b, sortOrder)),
  );

  let hierarchy = $derived(sidebarHierarchy(sortedSessions));
  let activeRootId = $derived(hierarchy.rootIdFor(activeSessionId));
  const search = createSidebarSearch(bridge, {
    drawerHidden: () => !isSplitLayout.matches && !showSidebar,
  });
  let guideReplay = 0;
  async function playReferenceGuide() {
    const replay = ++guideReplay;
    await tick();
    const sidebar = sidebarElement;
    if (!sidebar) return;
    // 先让抽屉完成入场，避免动画从抽屉的离场位置起画。
    sidebar.getBoundingClientRect();
    await Promise.allSettled(sidebar.getAnimations().map((animation) => animation.finished));
    if (replay !== guideReplay || !sidebar.isConnected || referenceGuide !== 'preview' ||
      appView.current !== AppViewType.Chat || (!isSplitLayout.matches && !showSidebar)) return;
    referenceDrag?.preview(sidebar.getBoundingClientRect(), layoutMode);
  }

  $effect(() => {
    if (!isMock || !mockSidebarDragGuide.requested || appView.current !== AppViewType.Chat) return;
    mockSidebarDragGuide.consume();
    referenceGuide = 'preview';
    openSidebar();
    void playReferenceGuide();
  });
  $effect(() => {
    if (!desktopSidebarOpen || (!isSplitLayout.matches && !showSidebar) || appView.current !== AppViewType.Chat) {
      referenceDrag?.cancelPreview();
    }
  });
  let statusFilterOptions = $derived<Array<{ value: SessionStatusFilter; label: string }>>([
    { value: 'all', label: m.sidebar_filter_all() },
    { value: 'running', label: m.sidebar_filter_running() },
    { value: 'pending', label: m.sidebar_filter_pending() },
    { value: 'unread', label: m.sidebar_filter_unread() },
  ]);

  type SessionStatusFilter = 'all' | Exclude<ConversationRowStatus, 'none'>;
  let statusFilter = $state<SessionStatusFilter>('all');
  const rowActions = $derived.by((): { triggerElement: HTMLElement; items: ActionMenuItem[] } | null => {
    const menu = rowMenu;
    switch (menu.kind) {
      case 'closed':
        return null;
      case 'session': {
        const session = sessions[menu.threadId]?.sessionItem;
        if (!session) return null;
        return { triggerElement: menu.triggerElement, items: sessionActionItems(bridge, session) };
      }
      case 'workspace':
        return {
          triggerElement: menu.triggerElement,
          items: [
            {
              id: 'edit-project',
              label: m.project_edit(),
              icon: Pencil,
              onSelect: () => handleRenameWorkspace(menu.workspaceId),
            },
            {
              id: 'remove-project',
              label: m.common_remove(),
              icon: Trash2,
              tone: 'danger',
              onSelect: () => handleRemoveWorkspace(menu.workspaceId),
            },
          ],
        };
    }
  });

  $effect(() => {
    const menu = rowMenu;
    if (menu.kind === 'closed') return;
    if (
      !desktopSidebarOpen ||
      (!showSidebar && !isSplitLayout.matches) ||
      search.normalizedQuery.length > 0 ||
      (menu.kind === 'workspace' &&
        (sessionListView !== SessionListView.Tree || !workspaceGroups.groups.some(
          (group) => group.type === 'workspace' && group.workspace.id === menu.workspaceId,
        ))) ||
      (menu.kind === 'session' &&
        !workspaceGroups.visibleSessions.some((session) => session.threadId === menu.threadId))
    ) closeRowMenu();
  });

  const workspaceGroups = createSidebarWorkspaceGroups(bridge, executionService, {
    sessions: () => hierarchy.roots,
    workspaces: () => workspaces,
    activeRootId: () => activeRootId,
    statusFilterIds: () => (statusFilter === 'all' ? null : conversationStatuses.rootIdsByStatus[statusFilter]),
    statusFor: (threadId) => conversationStatuses.statusFor(threadId),
  });
  const ITEM_ROW_CLASS = `flex items-center ${SIDEBAR_CONTENT_INSET_CLASS} ${APP_HEADER_ROW_CLASS} shrink-0 relative`;
  const SIDEBAR_NAV_ROW_CLASS = `group flex h-8 min-w-0 items-center overflow-hidden ${APP_INTERACTIVE_RADIUS_CLASS} ${APP_INTERACTIVE_TRANSITION_CLASS}`;
  /** 行内文字与图标之间的固定间距；保持常量，避免 margin 参与动画。 */
  const SIDEBAR_ROW_TEXT_REVEAL_CLASS = `${SIDEBAR_TEXT_REVEAL_CLASS} ml-2`;

  /** 侧栏图标槽和空占位共用尺寸与中心。 */
  const ICON_BOX_BASE = `${SIDEBAR_LEADING_SLOT_CLASS} rounded-lg transition-colors`;
  const ICON_BOX_TRANSPARENT = `${ICON_BOX_BASE}`;
  const collapsedRowWidthClass = $derived(desktopSidebarOpen ? 'w-full' : 'w-8');
</script>

{#snippet sessionRows(items: SessionListItem[])}
  {#each items as session (session.threadId)}
    {@const badge = conversationStatuses.badgeFor(session.threadId)}
    {@const progress = pendingSessionAction(bridge, session.threadId)}
    {@const terminalDescription = badge.type === 'running' && badge.activity.type === 'terminal'
      ? m.sidebar_background_terminals_running({ count: badge.activity.count })
      : undefined}
    <div {@attach trackSessionOffset} animate:sessionFlip={{
      duration: reducedMotion.matches || referenceDrag?.state.type === 'dragging' ? 0 : 160,
      easing: cubicOut,
    }}>
    <SidebarRow
      label={session.title}
      description={terminalDescription}
      selected={activeRootId === session.threadId}
      running={conversationStatuses.rootIdsByStatus.running.has(session.threadId)}
      onclick={() => handleLoadSession(session.threadId)}
      onLongPress={(detail) => openSessionMenu(session.threadId, detail.target)}
      referenceDragOptions={dragReference(session)}
    >
      {#snippet leading()}
        {#if progress}
          <SessionActionSpinner action={progress} />
        {:else if badge.type === 'pending'}
          <span aria-hidden="true" class="size-1.5 rounded-full bg-(--color-task-pending)"></span>
        {:else if badge.type === 'running'}
          {#if badge.activity.type === 'agent'}
            <DotGridLoader />
          {:else}
            <span aria-hidden="true" title={terminalDescription} class="flex text-text-secondary">
              <TerminalIcon size={14} />
            </span>
          {/if}
        {:else if badge.type === 'unread'}
          <span aria-hidden="true" class="size-1.5 rounded-full bg-accent"
          ></span>
        {:else if session.pinned && sessionListView !== SessionListView.Tree}
          <span aria-hidden="true" class="flex text-text-tertiary"><PinnedIcon size={12} /></span>
        {/if}
      {/snippet}
      <span class="block truncate">{session.title}</span>
      {#snippet trailing()}
        {#if canHover.matches}
          <div
            class="flex items-center opacity-0 transition-opacity group-hover/sidebar-row:opacity-100 focus-within:opacity-100"
          >
            <button
              type="button"
              class={SIDEBAR_SMALL_ICON_BUTTON_CLASS}
              title={m.sidebar_session_more()}
              aria-haspopup="menu"
              aria-expanded={rowMenu.kind === 'session' && rowMenu.threadId === session.threadId}
              onclick={(event) => {
                event.stopPropagation();
                const trigger = event.currentTarget;
                if (rowMenu.kind === 'session' && rowMenu.threadId === session.threadId) closeRowMenu();
                else openSessionMenu(session.threadId, trigger);
              }}
            >
              <MoreHorizontal size={14} />
            </button>
          </div>
        {/if}
      {/snippet}
    </SidebarRow>
    </div>
  {/each}
{/snippet}

<svelte:window onpointerdowncapture={search.handlePointerDown} />

<SidebarDrawer
  bind:asideElement={sidebarElement}
  {showSidebar}
  splitLayout={isSplitLayout.matches}
  {desktopSidebarOpen}
  {closeSidebar}
  {openSidebar}
  {edgeGestureTarget}
  referencingConversation={referenceDrag?.state.type === 'dragging'}
>
  <div class="flex h-full w-full flex-col">
    <!-- Header -->
    <div class={ITEM_ROW_CLASS}>
      <button
        type="button"
        class="{ICON_BOX_BASE} {APP_HEADER_NEUTRAL_FOREGROUND_CLASS} hover:bg-surface-hover"
        onclick={handleSidebarToggle}
        title={desktopSidebarOpen ? m.sidebar_collapse() : m.sidebar_expand()}
      >
        {#if desktopSidebarOpen}
          <Icons name="sidebar-open" size={ICON_SIZE} />
        {:else}
          <PanelLeft size={ICON_SIZE} />
        {/if}
      </button>
    </div>

    <!-- Actions -->
    <div class="space-y-0.5 px-2 pt-2 pb-1">
      <button
        class="{SIDEBAR_NAV_ROW_CLASS} {collapsedRowWidthClass} {appView.current ===
        AppViewType.Chat
          ? APP_INTERACTIVE_SELECTED_CLASS
          : APP_INTERACTIVE_IDLE_CLASS}"
        onclick={handleNewSession}
        title={m.sidebar_new_chat()}
      >
        <div class={ICON_BOX_TRANSPARENT}><SvgIcon src={newChatIconUrl} size={ICON_SIZE} /></div>
        <div
          class="{SIDEBAR_ROW_TEXT_REVEAL_CLASS} min-w-0 flex-1 {desktopSidebarOpen
            ? SIDEBAR_TEXT_REVEALED_CLASS
            : SIDEBAR_TEXT_HIDDEN_CLASS}"
        >
          <span class="block text-left text-sm font-medium">{m.sidebar_new_chat()}</span>
        </div>
      </button>

      <button
        class="{SIDEBAR_NAV_ROW_CLASS} {collapsedRowWidthClass} {appView.current ===
        AppViewType.Plugins
          ? APP_INTERACTIVE_SELECTED_CLASS
          : APP_INTERACTIVE_IDLE_CLASS}"
        onclick={() => {
          appView.switchToPlugins();
          closeSidebar();
        }}
        title={m.sidebar_plugins()}
      >
        <div class={ICON_BOX_TRANSPARENT}><Blocks size={ICON_SIZE} /></div>
        <div
          class="{SIDEBAR_ROW_TEXT_REVEAL_CLASS} min-w-0 flex-1 {desktopSidebarOpen
            ? SIDEBAR_TEXT_REVEALED_CLASS
            : SIDEBAR_TEXT_HIDDEN_CLASS}"
        >
          <span class="block text-left text-sm font-medium">{m.sidebar_plugins()}</span>
        </div>
      </button>
    </div>

    <div class="mt-4 flex min-h-0 flex-1 flex-col {SIDEBAR_TREE_ITEM_GAP_CLASS}">
      <SidebarTaskToolbar
        expanded={desktopSidebarOpen}
        {sessionListView}
        {sortOrder}
        onSortOrderChange={(order) => (sortOrder = order)}
        {onSessionListViewChange}
        onCreateWorkspace={() => {
          closeSidebar();
          onCreateWorkspace();
        }}
        {search}
      >
        {#snippet compactSearchResults()}
          {#if search.normalizedQuery.length > 0}
            <SidebarSearchResults {search} onSelect={handleLoadSession} />
          {:else}
            {#each hierarchy.roots as session (session.threadId)}
              <button
                type="button"
                class="{SIDEBAR_MENU_ITEM_CLASS} min-w-0"
                onclick={() => handleLoadSession(session.threadId)}
              >
                <span class="min-w-0 flex-1 truncate text-left">{session.title}</span>
              </button>
            {/each}
          {/if}
        {/snippet}
      </SidebarTaskToolbar>

      {#if desktopSidebarOpen && search.state.kind === 'open'}
        <div bind:this={search.scopeElement} class="shrink-0 px-2 pb-1">
          <SidebarSearchTabs scope={search.state.scope} onChange={search.selectScope} />
        </div>
      {:else if desktopSidebarOpen}
        <AppTabs
          tabClass={APP_PILL_TAB_CLASS}
          inactiveTextClass={SIDEBAR_TASK_FOREGROUND_CLASS}
          indicatorClass="rounded-full"
          ariaLabel={m.sidebar_tasks()}
          class="scrollbar-hide shrink-0 px-2 pb-1"
          options={statusFilterOptions}
          value={statusFilter}
          onChange={(value: SessionStatusFilter) => { statusFilter = value; }}
        >
          {#snippet trailing(option: { value: SessionStatusFilter })}
            {#if option.value !== 'all' && conversationStatuses.rootIdsByStatus[option.value].size > 0}
              <span class="text-[11px]">{conversationStatuses.rootIdsByStatus[option.value].size}</span>
            {/if}
          {/snippet}
        </AppTabs>
      {/if}

      <SidebarReferenceGuide
        visible={desktopSidebarOpen && (isSplitLayout.matches || showSidebar) && (
          referenceGuide === 'preview' || (referenceGuide === 'first-use' && referenceDrag?.available === true
            && search.normalizedQuery.length === 0 && workspaceGroups.visibleSessions.length > 0)
        )}
        touch={coarsePointer.matches}
        onDismiss={dismissReferenceGuide}
      />

      {#if desktopSidebarOpen && search.state.kind !== 'open' && workspaceGroups.machines.length > 0}
        <SidebarMachineSwitcher
          machines={workspaceGroups.machines}
          selection={workspaceGroups.selection}
          hiddenStatuses={workspaceGroups.hiddenStatuses}
          onSelect={workspaceGroups.select}
        />
      {/if}

      <!--
        收起态仅保留全局入口；缺少标题的文件夹与会话图标无法承担有效导航，所以整个列表直接隐藏。

        正因为收起态看不见，列表内部不要再分别判断 desktopSidebarOpen：那样每次开合都会为
        一屏都不会显示的内容挂载、卸载上百个图标与菜单组件。行只按展开态渲染一次即可。
      -->
      <div
        bind:this={search.listElement}
        use:sidebarTaskListViewport
        class="sidebar-task-list min-h-0 flex-1 overflow-x-hidden overflow-y-auto max-md:touch-pan-y {SIDEBAR_TREE_ITEM_GAP_CLASS} scrollbar-hide {SIDEBAR_CONTENT_INSET_CLASS} {desktopSidebarOpen
          ? ''
          : 'hidden'}"
      >
        {#if search.normalizedQuery.length > 0}
          <SidebarSearchResults {search} onSelect={handleLoadSession} />
        {:else if statusFilter !== 'all' && workspaceGroups.visibleSessions.length === 0}
          <div class="px-2 py-6 text-center text-xs text-text-muted">
            {m.sidebar_search_no_results()}
          </div>
        {:else if sessionListView === SessionListView.Tree}
          <SidebarTaskTree
            groups={workspaceGroups.groups}
            canHover={canHover.matches}
            isWorkspaceGroupExpanded={workspaceGroups.isExpanded}
            toggleWorkspaceGroup={workspaceGroups.toggle}
            {handleWorkspaceLongPress}
            {handleNewSessionInWorkspace}
            {toggleWorkspaceMenu}
            activeWorkspaceMenuId={rowMenu.kind === 'workspace' ? rowMenu.workspaceId : null}
            {sessionRows}
          />
        {:else}
          {@render sessionRows(workspaceGroups.visibleSessions)}
        {/if}
      </div>

      <!-- 只切换同一个菜单的开关；若联动挂载组件，Svelte 的局部入场不会运行。 -->
      <ActionMenu
        open={rowActions !== null}
        items={rowActions?.items ?? []}
        triggerElement={rowActions?.triggerElement}
        exclude={[rowActions?.triggerElement]}
        side="bottom"
        align="start"
        motion="drop"
        onClose={closeRowMenu}
      />
    </div>

    <!-- Sidebar Bottom -->
    <div class="sidebar-footer shrink-0 px-2 pt-2">
      <button
        class="{SIDEBAR_NAV_ROW_CLASS} {collapsedRowWidthClass} shrink-0 {appView.current ===
        AppViewType.Settings
          ? APP_INTERACTIVE_SELECTED_CLASS
          : APP_INTERACTIVE_IDLE_CLASS}"
        onclick={() => {
          appView.switchToSettings();
          closeSidebar();
        }}
        title={m.settings_title()}
      >
        <div class={ICON_BOX_TRANSPARENT}><SettingsIcon size={ICON_SIZE} /></div>
        <div
          class="{SIDEBAR_ROW_TEXT_REVEAL_CLASS} min-w-0 flex-1 {desktopSidebarOpen
            ? SIDEBAR_TEXT_REVEALED_CLASS
            : SIDEBAR_TEXT_HIDDEN_CLASS}"
        >
          <span class="block text-left text-sm font-medium">{m.settings_title()}</span>
        </div>
      </button>
    </div>
  </div>
</SidebarDrawer>

<style>
  .sidebar-footer {
    padding-block-end: calc(var(--spacing) * 2 + var(--app-safe-area-bottom));
  }

  .sidebar-task-list {
    --sidebar-list-fade-height: 1.5rem;
    max-height: var(--sidebar-task-list-available-height, none);
    /* 滚到底时，最后一行仍在渐隐区上方完整可见。 */
    padding-block-end: var(--sidebar-list-fade-height);
    scroll-padding-block-end: var(--sidebar-list-fade-height);
    /* 只淡出列表像素，不给玻璃背景叠加颜色。 */
    mask-image: linear-gradient(
      to bottom,
      #000 calc(100% - var(--sidebar-list-fade-height)),
      transparent
    );
  }

  @keyframes seamless-shimmer {
    0% {
      transform: translateX(-100%);
    }
    100% {
      transform: translateX(100%);
    }
  }
  .animate-seamless-shimmer {
    animation: seamless-shimmer 2.5s infinite linear;
  }
  :global(.scrollbar-hide::-webkit-scrollbar) {
    display: none;
  }
  :global(.scrollbar-hide) {
    -ms-overflow-style: none;
    scrollbar-width: none;
  }
</style>

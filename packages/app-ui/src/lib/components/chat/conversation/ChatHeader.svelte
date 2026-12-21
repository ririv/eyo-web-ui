<script lang="ts">
  import { ArrowLeft, ChevronDown, Folder, PanelRight } from '@lucide/svelte';
  import { drag } from '@ririv/shared-kit';
  import { ActionMenu, AppListRow, type ActionMenuItem } from '@ririv/shared-kit-svelte';
  import type { ThreadBreadcrumbItem } from '$lib/navigation/threadBreadcrumbs';
  import type { SessionActionProgress } from '$lib/navigation/sessionActions';
  import SessionActionSpinner from '$lib/components/controls/SessionActionSpinner.svelte';
  import type { RightPanelControl } from '$lib/plugins/rightPanels';
  import { ownsHorizontalTouch } from '$lib/navigation/horizontalTouch';
  import { readSafeAreaInsets } from '$lib/viewport/safeArea';
  import RightPanelMenu from '$lib/components/plugins/RightPanelMenu.svelte';
  import OpenSidebarButton from './OpenSidebarButton.svelte';
  import AgentViewportHeaderControl from './AgentViewportHeaderControl.svelte';
  import ContextUsageRing from '../input/context/ContextUsageRing.svelte';
  import type { EnvironmentConnectionStatus, McpStartupStatus } from '$lib/types';
  import SessionStatusIndicator from '../interaction/SessionStatusIndicator.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import {
    APP_ACTION_CONTROL_BOX_CLASS,
    APP_ACTION_CONTROL_ICON_SIZE,
    APP_ACTION_CONTROL_TEXT_CLASS,
    APP_ICON_CONTROL_SELECTED_CLASS,
    APP_HEADER_NEUTRAL_FOREGROUND_CLASS,
    APP_HEADER_NEUTRAL_ICON_BUTTON_CLASS,
    APP_CHAT_HEADER_CONTROL_CLASS,
    APP_CHAT_HEADER_FRAME_CLASS,
    APP_CHAT_HEADER_ICON_CONTROL_CLASS,
    APP_INTERACTIVE_TRANSITION_CLASS,
  } from '$lib/styles/appControls';

  let {
    breadcrumbs,
    onOpenThread,
    onOpenSidebar,
    rightPanel = null,
    rightPanelGestureTarget,
    mcpStartupStatus = null,
    environmentConnection = null,
    onReconnectEnvironment,
    sessionActions = [],
    sessionProgress,
    projectName,
    contextUsageMenu,
    className = '',
  }: {
    breadcrumbs: ThreadBreadcrumbItem[];
    onOpenThread: (threadId: string) => void;
    onOpenSidebar: () => void;
    rightPanel?: RightPanelControl | null;
    rightPanelGestureTarget?: HTMLElement;
    mcpStartupStatus?: Record<string, McpStartupStatus> | null;
    environmentConnection?: EnvironmentConnectionStatus | null;
    onReconnectEnvironment?: () => Promise<void>;
    sessionActions?: ActionMenuItem[];
    sessionProgress?: SessionActionProgress;
    projectName?: string;
    contextUsageMenu?: { title: string; percent: number | null; open: () => void };
    className?: string;
  } = $props();
  let isMenuOpen = $state(false);
  let menuTriggerElement = $state<HTMLButtonElement>();
  let isRightPanelMenuOpen = $state(false);
  let rightPanelTriggerElement = $state<HTMLButtonElement>();
  let rightPanelMenuAnchor = $state<HTMLDivElement>();
  let hideRightPanelButton = $derived(rightPanel?.inputMode === 'touch');
  let hasRightPanelSwipe = $derived(rightPanel !== null && rightPanel.inputMode !== 'pointer');
  let root = $derived(breadcrumbs[0]);
  let current = $derived(breadcrumbs.at(-1));
  let isSubagent = $derived(breadcrumbs.length > 1);
  let menuItems: ActionMenuItem[] = $derived(
    [
      ...sessionActions,
      ...(contextUsageMenu
        ? [{
            id: 'context',
            label: contextUsageMenu.title,
            onSelect: openContextUsage,
            separatorBefore: true,
          }]
        : []),
    ],
  );

  function openContextUsage() {
    // 抽屉关闭时，焦点回到仍在页面里的会话标题。
    menuTriggerElement?.focus({ preventScroll: true });
    contextUsageMenu?.open();
  }

  // 只有一个可用面板时直接打开；多个时先选择，避免顶栏堆叠多个同形按钮。
  function toggleRightPanel() {
    if (!rightPanel) return;
    if (rightPanel.open) {
      rightPanel.onClose();
      return;
    }
    if (rightPanel.panels.length === 1) {
      rightPanel.onOpen(rightPanel.panels[0].id);
      return;
    }
    isRightPanelMenuOpen = !isRightPanelMenuOpen;
  }

  function canSwipeOpenRightPanel() {
    return rightPanel?.canSwipeOpen && !rightPanel.open && !isRightPanelMenuOpen;
  }

  $effect(() => {
    const target = rightPanelGestureTarget;
    if (!target || !hasRightPanelSwipe) return;
    let hadSecondContact = false;
    function rejectPinch(event: PointerEvent) {
      if (!event.isPrimary && event.pointerType === 'touch') hadSecondContact = true;
    }
    target.addEventListener('pointerdown', rejectPinch, true);
    const opener = drag(target, {
      axis: 'x',
      pointerTypes: ['touch', 'pen'],
      slop: 10,
      origin: 'press',
      canActivate: ({ deltaX, deltaY }) => !hadSecondContact && -deltaX > Math.abs(deltaY) * 1.25,
      canStart(event) {
        hadSecondContact = false;
        if (!canSwipeOpenRightPanel() || document.getSelection()?.isCollapsed === false) return false;
        // 从右侧内缘往里拉，屏幕最边缘留给系统返回。不接管控件、代码或内嵌内容的手势。
        const rightEdge = Math.min(target.getBoundingClientRect().right, window.innerWidth - readSafeAreaInsets().right);
        const inset = rightEdge - event.clientX;
        return (
          inset >= 16 &&
          inset <= 72 &&
          !event.composedPath().some(ownsHorizontalTouch) &&
          event.target instanceof Element &&
          !event.target.closest(
            'button, a, input, textarea, select, [contenteditable], [role="button"], [role="slider"], pre, table, iframe',
          )
        );
      },
      onEnd({ deltaX }) {
        if (!hadSecondContact && deltaX <= -48 && canSwipeOpenRightPanel()) toggleRightPanel();
      },
    });
    return () => {
      target.removeEventListener('pointerdown', rejectPinch, true);
      opener.destroy();
    };
  });
</script>

<div data-chat-header class="{APP_CHAT_HEADER_FRAME_CLASS} {className}">
  <OpenSidebarButton class="md:hidden {APP_CHAT_HEADER_ICON_CONTROL_CLASS}" onclick={onOpenSidebar} />
  <div class="flex min-w-0 flex-1 items-center gap-1 max-md:gap-2">
    {#if sessionProgress}<SessionActionSpinner action={sessionProgress} />{/if}
    {#if isSubagent && root && current}
      <button
        type="button"
        class="{APP_HEADER_NEUTRAL_ICON_BUTTON_CLASS} {APP_CHAT_HEADER_ICON_CONTROL_CLASS}"
        aria-label={m.chat_header_return_main()}
        title={root.label}
        onclick={() => onOpenThread(root.threadId)}
      >
        <ArrowLeft size={APP_ACTION_CONTROL_ICON_SIZE} />
      </button>
      <span class="min-w-0 truncate px-1 font-medium max-md:px-3 max-md:leading-10 {APP_HEADER_NEUTRAL_FOREGROUND_CLASS}" title={current.label}
        >{current.label}</span
      >
    {:else if current && menuItems.length > 0}
      <!-- 点击标题打开当前会话的操作菜单。 -->
      <button
        bind:this={menuTriggerElement}
        type="button"
        class={`flex max-w-full min-w-0 items-center rounded-control px-2 hover:bg-surface-hover max-md:px-3 md:gap-1 md:pr-1.5 ${isMenuOpen ? 'bg-surface-hover' : ''} ${APP_HEADER_NEUTRAL_FOREGROUND_CLASS} ${APP_ACTION_CONTROL_BOX_CLASS} ${APP_ACTION_CONTROL_TEXT_CLASS} ${APP_INTERACTIVE_TRANSITION_CLASS} ${APP_CHAT_HEADER_CONTROL_CLASS}`}
        title={current.label}
        aria-label={m.chat_header_session_actions()}
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        onclick={() => (isMenuOpen = !isMenuOpen)}
      >
        <span class="min-w-0 truncate font-medium">{current.label}</span>
        <ChevronDown
          size={14}
          class={`hidden shrink-0 transition-transform md:block ${isMenuOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      <ActionMenu
        open={isMenuOpen}
        items={menuItems}
        side="bottom"
        align="start"
        exclude={[menuTriggerElement]}
        triggerElement={menuTriggerElement}
        onClose={() => (isMenuOpen = false)}
        class="w-56"
      >
        {#snippet itemLeading(item: ActionMenuItem)}
          {#if item.id === 'context' && contextUsageMenu}
            <ContextUsageRing percent={contextUsageMenu.percent} class="size-4" />
          {:else if item.icon}
            <item.icon size={15} />
          {/if}
        {/snippet}
        {#snippet header()}
          {#if projectName}
            <div class="mb-1 border-b border-border-subtle">
              <AppListRow radius="menu" leadingColor="inherit">
                {#snippet leading()}<Folder size={15} aria-hidden="true" />{/snippet}
                <span class="block truncate font-medium" title={projectName}>{projectName}</span>
              </AppListRow>
            </div>
          {/if}
        {/snippet}
      </ActionMenu>
    {:else}
      <span class="min-w-0 truncate px-2 font-medium max-md:px-3 max-md:leading-10 {APP_HEADER_NEUTRAL_FOREGROUND_CLASS}" title={current?.label}
        >{current?.label ?? m.chat_new_chat()}</span
      >
    {/if}
    <!-- 状态属于当前会话，紧跟标题；标题过长时由标题截断，状态按钮始终可见。只有一个圆点，移动端不加控件底色。 -->
    {#if mcpStartupStatus || environmentConnection}
      <SessionStatusIndicator
        mcp={mcpStartupStatus}
        environment={environmentConnection}
        {onReconnectEnvironment}
        triggerClass="max-md:pointer-events-auto max-md:size-10 max-md:shrink-0 max-md:rounded-full"
      />
    {/if}
  </div>
  <div bind:this={rightPanelMenuAnchor} class="flex h-8 shrink-0 items-center justify-end gap-0.5 max-md:gap-2">
    {#if current}
      {#key current.threadId}
        <AgentViewportHeaderControl threadId={current.threadId} />
      {/key}
    {/if}
    {#if rightPanel}
      {@const panel = rightPanel}
      {#snippet panelButton()}
        <button
          bind:this={rightPanelTriggerElement}
          type="button"
          class="{panel.open || isRightPanelMenuOpen
            ? APP_ICON_CONTROL_SELECTED_CLASS
            : APP_HEADER_NEUTRAL_ICON_BUTTON_CLASS} {APP_CHAT_HEADER_ICON_CONTROL_CLASS}"
          title={panel.open ? m.right_panel_back() : m.right_panel_open()}
          aria-label={panel.open ? m.right_panel_back() : m.right_panel_open()}
          aria-expanded={panel.panels.length > 1 ? isRightPanelMenuOpen : undefined}
          aria-pressed={panel.open}
          onclick={toggleRightPanel}
        >
          <PanelRight size={APP_ACTION_CONTROL_ICON_SIZE} />
        </button>
      {/snippet}
      {#if hideRightPanelButton}
        <span class="sr-only focus-within:not-sr-only">{@render panelButton()}</span>
      {:else}
        {@render panelButton()}
      {/if}
      <RightPanelMenu
        open={isRightPanelMenuOpen}
        panels={rightPanel.panels}
        triggerElement={hideRightPanelButton ? rightPanelMenuAnchor : rightPanelTriggerElement}
        onSelect={(panelId) => rightPanel?.onOpen(panelId)}
        onClose={() => (isRightPanelMenuOpen = false)}
      />
    {/if}
  </div>
</div>

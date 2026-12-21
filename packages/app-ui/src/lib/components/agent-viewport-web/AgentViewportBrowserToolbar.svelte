<script lang="ts">
  import { systemTextInput } from '$lib/actions/systemTextInput';
  import {
    ArrowLeft,
    ArrowRight,
    ChevronsLeft,
    ChevronsRight,
    RotateCw,
    Square,
  } from '@lucide/svelte';
  import { safeErrorKind, drag, type DragEventDetail } from '@ririv/shared-kit';
  import { AppSurface, IconButton } from '@ririv/shared-kit-svelte';
  import { getContext, onMount, tick } from 'svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { AgentViewportSurface } from '$lib/viewport/agentViewport.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import {
    clampAgentViewportToolbarCenterY,
    DEFAULT_AGENT_VIEWPORT_TOOLBAR_VERTICAL_PLACEMENT,
    resolveAgentViewportExpandedToolbarGesture,
    resolveAgentViewportToolbarEdge,
    resolveAgentViewportToolbarTop,
    type AgentViewportToolbarEdge,
    type AgentViewportToolbarVerticalPlacement,
  } from './agentViewportBrowserToolbar';

  let {
    threadId,
    surface,
    onRegionLayoutChange,
  }: {
    threadId: string;
    surface: Extract<AgentViewportSurface, { type: 'browser' }>;
    onRegionLayoutChange: () => void;
  } = $props();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const defaultExpandedToolbarHeight = 42;
  const collapsedToolbarHeight = 44;
  let expanded = $state(false);
  let expandedToolbarElement = $state<HTMLElement>();
  let collapsedToolbarElement = $state<HTMLButtonElement>();
  let expandedToolbarHeight = $state(defaultExpandedToolbarHeight);
  let editor = $state<{ type: 'following' } | { type: 'editing'; address: string }>({
    type: 'following',
  });
  const address = $derived(editor.type === 'editing' ? editor.address : surface.url);
  let collapsedEdge = $state<AgentViewportToolbarEdge>('right');
  let expandedHandleEdge = $state<AgentViewportToolbarEdge>('right');
  let verticalPlacement = $state<AgentViewportToolbarVerticalPlacement>(
    DEFAULT_AGENT_VIEWPORT_TOOLBAR_VERTICAL_PLACEMENT,
  );
  let viewportHeight = $state(0);
  let placementReady = $derived(verticalPlacement.type === 'top-anchor' || viewportHeight > 0);
  type ToolbarDragSessionBase = {
    startX: number;
    startY: number;
    startCenterY: number;
    toolbarHeight: number;
    moved: boolean;
  };

  type ToolbarDragSession =
    | (ToolbarDragSessionBase & { type: 'collapsed' })
    | (ToolbarDragSessionBase & { type: 'expanded' });

  let dragSession: ToolbarDragSession | null = null;

  onMount(() => {
    viewportHeight = window.innerHeight;
  });

  function handleViewportResize() {
    viewportHeight = window.innerHeight;
    void tick().then(onRegionLayoutChange);
  }

  function expandedToolbarTop(): string {
    if (verticalPlacement.type === 'top-anchor') {
      return 'max(10px, env(safe-area-inset-top))';
    }
    return `${resolveAgentViewportToolbarTop(
      verticalPlacement.centerRatio,
      expandedToolbarHeight,
      viewportHeight,
    )}px`;
  }

  function collapsedToolbarTop(): string {
    if (verticalPlacement.type === 'top-anchor') {
      return `calc(max(10px, env(safe-area-inset-top)) - ${(collapsedToolbarHeight - defaultExpandedToolbarHeight) / 2}px)`;
    }
    return `${resolveAgentViewportToolbarTop(
      verticalPlacement.centerRatio,
      collapsedToolbarHeight,
      viewportHeight,
    )}px`;
  }

  function setToolbarExpanded(nextExpanded: boolean) {
    if (expanded === nextExpanded) return;
    if (nextExpanded) expandedHandleEdge = collapsedEdge;
    expanded = nextExpanded;
    void tick().then(onRegionLayoutChange);
  }

  function collapseToolbar() {
    if (!expandedToolbarElement) throw new Error('浏览器工具栏尚未挂载');
    const rect = expandedToolbarElement.getBoundingClientRect();
    verticalPlacement = {
      type: 'relative',
      centerRatio: (rect.top + rect.height / 2) / window.innerHeight,
    };
    setToolbarExpanded(false);
  }

  async function runCommand(
    command: 'back' | 'forward' | 'reload' | 'stop' | 'navigate',
    nextAddress?: string,
  ) {
    try {
      await bridge.rpc('i-platform/workspace/browser/command', {
        threadId,
        command,
        ...(command === 'navigate' ? { address: nextAddress } : {}),
      });
      return true;
    } catch (error) {
      sharedMessageStore.error(m.agent_viewport_browser_command_failed());
      console.error('执行副屏浏览器操作失败', safeErrorKind(error));
      return false;
    }
  }

  async function navigateTo(value: string) {
    const nextAddress = value.trim();
    if (!nextAddress) return;
    if (await runCommand('navigate', nextAddress)) {
      (document.activeElement as HTMLElement | null)?.blur();
      editor = { type: 'following' };
    }
  }

  function beginCollapsedDrag({ x, y }: DragEventDetail) {
    const button = collapsedToolbarElement;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    dragSession = {
      type: 'collapsed',
      startX: x,
      startY: y,
      startCenterY: rect.top + rect.height / 2,
      toolbarHeight: rect.height,
      moved: false,
    };
  }

  function moveCollapsedDrag(event: DragEventDetail) {
    const session = dragSession;
    if (!session || session.type !== 'collapsed') return;
    const distance = Math.hypot(event.x - session.startX, event.y - session.startY);
    if (!session.moved && distance < 5) return;
    session.moved = true;
    collapsedEdge = resolveAgentViewportToolbarEdge(event.x, window.innerWidth);
    const nextCenterY = clampAgentViewportToolbarCenterY(
      session.startCenterY + event.y - session.startY,
      session.toolbarHeight,
      window.innerHeight,
    );
    verticalPlacement = {
      type: 'relative',
      centerRatio: nextCenterY / window.innerHeight,
    };
    viewportHeight = window.innerHeight;
    event.preventDefault();
  }

  function endCollapsedDrag(event: DragEventDetail) {
    const session = dragSession;
    if (!session || session.type !== 'collapsed') return;
    dragSession = null;
    if (session.moved) {
      void tick().then(onRegionLayoutChange);
      event.preventDefault();
    } else {
      setToolbarExpanded(true);
    }
  }

  function cancelCollapsedDrag() {
    const session = dragSession;
    if (!session || session.type !== 'collapsed') return;
    dragSession = null;
    if (session.moved) void tick().then(onRegionLayoutChange);
  }

  function expandToolbar(event: MouseEvent) {
    if (event.detail === 0) setToolbarExpanded(true);
  }

  function beginExpandedDrag({ x, y }: DragEventDetail) {
    if (!expandedToolbarElement) throw new Error('浏览器工具栏尚未挂载');
    const rect = expandedToolbarElement.getBoundingClientRect();
    dragSession = {
      type: 'expanded',
      startX: x,
      startY: y,
      startCenterY: rect.top + rect.height / 2,
      toolbarHeight: rect.height,
      moved: false,
    };
  }

  function moveExpandedDrag(event: DragEventDetail) {
    const session = dragSession;
    if (!session || session.type !== 'expanded') return;
    const distance = Math.hypot(event.x - session.startX, event.y - session.startY);
    if (!session.moved && distance < 5) return;
    session.moved = true;
    const nextCenterY = clampAgentViewportToolbarCenterY(
      session.startCenterY + event.y - session.startY,
      session.toolbarHeight,
      window.innerHeight,
    );
    verticalPlacement = {
      type: 'relative',
      centerRatio: nextCenterY / window.innerHeight,
    };
    viewportHeight = window.innerHeight;
    event.preventDefault();
  }

  function endExpandedDrag(event: DragEventDetail) {
    const session = dragSession;
    if (!session || session.type !== 'expanded') return;
    dragSession = null;
    if (session.moved) {
      const gesture = resolveAgentViewportExpandedToolbarGesture({
        startX: session.startX,
        startY: session.startY,
        endX: event.x,
        endY: event.y,
      });
      if (gesture.type === 'collapse') {
        collapsedEdge = gesture.edge;
        collapseToolbar();
      } else {
        void tick().then(onRegionLayoutChange);
      }
      event.preventDefault();
    } else {
      collapseToolbar();
    }
  }

  function cancelExpandedDrag() {
    const session = dragSession;
    if (!session || session.type !== 'expanded') return;
    dragSession = null;
    if (session.moved) void tick().then(onRegionLayoutChange);
  }

  function collapseToolbarFromKeyboard(event: MouseEvent) {
    if (event.detail === 0) collapseToolbar();
  }
</script>

<svelte:window onresize={handleViewportResize} />

{#snippet collapseHandle()}
  <button
    type="button"
    class="agent-viewport-toolbar-action group/toolbar-handle inline-flex h-9 w-9 shrink-0 cursor-grab touch-none items-center justify-center !rounded-[13px] border-0 bg-transparent p-0 text-text-muted active:!cursor-grabbing"
    aria-label={m.agent_viewport_browser_toolbar_handle()}
    onclick={collapseToolbarFromKeyboard}
    use:drag={{
      axis: 'both',
      pointerTypes: ['mouse', 'touch', 'pen'],
      onStart: beginExpandedDrag,
      onMove: moveExpandedDrag,
      onEnd: endExpandedDrag,
      onCancel: cancelExpandedDrag,
    }}
  >
    <span
      class="h-4 w-1 rounded-full bg-text-muted/50 transition-[height,background-color] duration-[var(--motion-fast)] group-hover/toolbar-handle:bg-text-secondary/60 group-active/toolbar-handle:h-5"
      aria-hidden="true"
    ></span>
  </button>
{/snippet}

{#if placementReady}
  <nav
    bind:this={expandedToolbarElement}
    bind:clientHeight={expandedToolbarHeight}
    data-agent-hit-region={expanded ? true : undefined}
    class="agent-viewport-browser-toolbar pointer-events-none fixed right-3 left-3 z-[60] mx-auto max-w-2xl select-none"
    class:agent-viewport-browser-toolbar-expanded={expanded}
    class:agent-viewport-browser-toolbar-left={collapsedEdge === 'left'}
    style:top={expandedToolbarTop()}
    aria-label={m.agent_viewport_browser_toolbar()}
    aria-hidden={!expanded}
    inert={!expanded}
  >
    <AppSurface tone="glass" radius="popover" padding="none" shadow="control" class="p-0.5">
      <form class="flex min-w-0 items-center gap-0.5" onsubmit={(event) => { event.preventDefault(); void navigateTo(address); }}>
        {#if expandedHandleEdge === 'left'}
          {@render collapseHandle()}
        {/if}
        <IconButton
          size="lg"
          class="agent-viewport-toolbar-action !rounded-[13px]"
          disabled={!surface.canGoBack}
          ariaLabel={m.agent_viewport_browser_back()}
          onclick={() => void runCommand('back')}
        >
          <ArrowLeft size={19} />
        </IconButton>
        <IconButton
          size="lg"
          class="agent-viewport-toolbar-action !rounded-[13px]"
          disabled={!surface.canGoForward}
          ariaLabel={m.agent_viewport_browser_forward()}
          onclick={() => void runCommand('forward')}
        >
          <ArrowRight size={19} />
        </IconButton>

        <label
          class="agent-viewport-toolbar-address mx-1 flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[13px] px-3"
        >
          <span class="sr-only">{m.agent_viewport_browser_address()}</span>
          <input
            class="min-w-0 flex-1 bg-transparent text-base text-text-primary outline-none"
            use:systemTextInput={{ kind: 'url', confirmText: m.common_confirm(), onConfirmed: (value) => { void navigateTo(value); } }}
            aria-label={m.agent_viewport_browser_address()}
            value={address}
            oninput={(event) => (editor = { type: 'editing', address: event.currentTarget.value })}
            onfocus={() => (editor = { type: 'editing', address })}
            onblur={() => (editor = { type: 'following' })}
            enterkeyhint="go"
            inputmode="url"
            autocomplete="url"
            autocapitalize="none"
            spellcheck="false"
          />
        </label>

        <IconButton
          size="lg"
          class="agent-viewport-toolbar-action !rounded-[13px]"
          ariaLabel={surface.loading
            ? m.agent_viewport_browser_stop()
            : m.agent_viewport_browser_reload()}
          onclick={() => void runCommand(surface.loading ? 'stop' : 'reload')}
        >
          {#if surface.loading}
            <Square size={16} fill="currentColor" />
          {:else}
            <RotateCw size={18} />
          {/if}
        </IconButton>
        {#if expandedHandleEdge === 'right'}
          {@render collapseHandle()}
        {/if}
      </form>
    </AppSurface>
  </nav>

  <div
    data-agent-hit-region={!expanded ? true : undefined}
    class="agent-viewport-browser-toolbar-compact pointer-events-none fixed z-[60] touch-none select-none"
    class:agent-viewport-browser-toolbar-compact-visible={!expanded}
    class:left-0={collapsedEdge === 'left'}
    class:right-0={collapsedEdge === 'right'}
    style:top={collapsedToolbarTop()}
    aria-hidden={expanded}
    inert={expanded}
  >
    <button
      type="button"
      bind:this={collapsedToolbarElement}
      class="flex h-11 w-10 items-center justify-center bg-transparent text-text-secondary transition-[color,transform] duration-[var(--motion-fast)] outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-90 can-hover:hover:text-text-primary"
      aria-label={m.agent_viewport_browser_toolbar_expand()}
      aria-expanded="false"
      use:drag={{
        axis: 'both',
        pointerTypes: ['mouse', 'touch', 'pen'],
        onStart: beginCollapsedDrag,
        onMove: moveCollapsedDrag,
        onEnd: endCollapsedDrag,
        onCancel: cancelCollapsedDrag,
      }}
      onclick={expandToolbar}
    >
      {#if collapsedEdge === 'left'}
        <ChevronsRight size={20} strokeWidth={1.8} />
      {:else}
        <ChevronsLeft size={20} strokeWidth={1.8} />
      {/if}
    </button>
  </div>
{/if}

<style>
  .agent-viewport-browser-toolbar {
    --agent-viewport-toolbar-collapsed-inset: inset(0 0 0 calc(100% - 40px) round 16px);
    --agent-viewport-toolbar-collapsed-translate-x: 12px;
    clip-path: var(--agent-viewport-toolbar-collapsed-inset);
    opacity: 0;
    transform: translateX(var(--agent-viewport-toolbar-collapsed-translate-x));
    transition:
      clip-path 220ms cubic-bezier(0.22, 1, 0.36, 1),
      transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
      opacity 70ms linear 130ms;
  }

  .agent-viewport-browser-toolbar-left {
    --agent-viewport-toolbar-collapsed-inset: inset(0 calc(100% - 40px) 0 0 round 16px);
    --agent-viewport-toolbar-collapsed-translate-x: -12px;
  }

  .agent-viewport-browser-toolbar-expanded {
    clip-path: inset(0 round 16px);
    opacity: 1;
    pointer-events: auto;
    transform: translateX(0);
    transition:
      clip-path 220ms cubic-bezier(0.22, 1, 0.36, 1),
      transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
      opacity 70ms linear;
  }

  .agent-viewport-browser-toolbar-compact {
    opacity: 0;
    transition: opacity 70ms linear;
  }

  .agent-viewport-browser-toolbar-compact-visible {
    opacity: 1;
    pointer-events: auto;
    transition: opacity 70ms linear 130ms;
  }

  :global(.agent-viewport-toolbar-action) {
    position: relative;
    background-color: transparent !important;
  }

  :global(.agent-viewport-toolbar-action)::before {
    position: absolute;
    inset: 2px;
    border-radius: 11px;
    background-color: transparent;
    content: '';
    transition: background-color var(--motion-fast);
  }

  @media (hover: hover) {
    :global(.agent-viewport-toolbar-action:not(:disabled):hover)::before {
      background-color: var(--color-surface-hover);
    }
  }

  .agent-viewport-toolbar-address {
    position: relative;
  }

  .agent-viewport-toolbar-address::before {
    position: absolute;
    inset: 2px 0;
    border-radius: 11px;
    background-color: var(--color-surface-input);
    content: '';
  }

  .agent-viewport-toolbar-address > input {
    position: relative;
  }
</style>

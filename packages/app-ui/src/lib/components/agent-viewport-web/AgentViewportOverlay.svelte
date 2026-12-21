<script lang="ts">
  import { getContext, onMount, untrack } from 'svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { LoaderCircle, MessageCircle } from '@lucide/svelte';
  import { updateViewportActivity, type ViewportActivity } from './agentViewportActivity';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { SessionStatePayload } from '$lib/types';
  import type { AgentViewportSurface as AgentViewportSurfaceState } from '$lib/viewport/agentViewport.svelte';
  import AgentViewportCompactControl from './AgentViewportCompactControl.svelte';
  import AgentViewportSurface from './AgentViewportSurface.svelte';
  import AgentViewportBrowserToolbar from './AgentViewportBrowserToolbar.svelte';
  import {
    anchorAgentViewportCompactControlToComposer,
    DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
    DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_PLACEMENT,
    type AgentViewportCompactControlPlacement,
  } from '$lib/viewport/agentViewportCompactControl';
  import { createAgentViewportMorph } from './agentViewportMorph';
  import {
    installAgentViewportRegionReporter,
    type AgentViewportInputRegion,
    type AgentViewportRegionReporter,
  } from './agentViewportInputRegions';

  let {
    threadId,
    session,
    sessions,
    panel,
    surface,
  }: {
    threadId: string;
    session: SessionStatePayload | null;
    sessions: Record<string, SessionStatePayload>;
    panel: 'icon' | 'composer' | 'currentTurn';
    surface: AgentViewportSurfaceState;
  } = $props();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  let reading = $state(false);
  // 最小化会卸载输入组件，草稿留在浮层中并按会话隔离。
  let drafts = $state<Record<string, string>>({});
  let activity = $state<ViewportActivity>(untrack(() => ({ threadId, status: 'idle' })));
  $effect(() => {
    const running = session?.agentTurnRunning;
    if (running === undefined) return;
    const next = updateViewportActivity(
      untrack(() => activity),
      threadId,
      running,
      panel === 'currentTurn' && reading,
    );
    activity = next;
  });
  let root = $state<HTMLElement>();
  let reporter: AgentViewportRegionReporter | null = null;
  let compactControlPlacement = $state<AgentViewportCompactControlPlacement>(
    DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_PLACEMENT,
  );
  type WorkspaceExitState = { type: 'idle' } | { type: 'transitioning' };
  let workspaceExitState = $state<WorkspaceExitState>({ type: 'idle' });
  const [morphSend, morphReceive] = createAgentViewportMorph();

  function publishRegions(regions: AgentViewportInputRegion[]) {
    void bridge
      .rpc('i-platform/workspace/input-regions/set', {
        threadId,
        policy: 'regions',
        regions,
      })
      .catch((error) => console.error('同步 Agent 触摸区域失败', safeErrorKind(error)));
  }

  /** 最小化时可指定图标落点；返回宿主是否接受了切换，失败时调用方据此恢复拖动预览。 */
  function setPanel(
    nextPanel: 'icon' | 'composer' | 'currentTurn',
    iconPlacement?: AgentViewportCompactControlPlacement,
  ): Promise<boolean> {
    if (nextPanel === panel) return Promise.resolve(true);
    if (nextPanel === 'icon' && iconPlacement) {
      compactControlPlacement = iconPlacement;
    } else if (nextPanel === 'icon' && compactControlPlacement.type === 'composer-anchor') {
      if (!root) throw new Error('Agent 浮层根节点尚未挂载');
      const composer = root.querySelector<HTMLElement>('[data-agent-viewport-composer]');
      if (!composer) throw new Error('Agent 输入栏尚未挂载');
      compactControlPlacement = anchorAgentViewportCompactControlToComposer(
        composer.getBoundingClientRect(),
        window.innerHeight,
      );
    }
    return bridge.rpc('i-platform/workspace/panel/set', { threadId, panel: nextPanel }).then(
      () => true,
      (error) => {
        console.error('切换 Agent 浮层状态失败', safeErrorKind(error));
        sharedMessageStore.error(m.agent_viewport_panel_failed());
        return false;
      },
    );
  }

  async function shrinkViewport() {
    if (workspaceExitState.type !== 'idle') return;
    workspaceExitState = { type: 'transitioning' };
    try {
      await bridge.rpc('i-platform/workspace/layout/set', { threadId, layout: 'windowed' });
    } catch (error) {
      console.error('切换副屏小窗失败', safeErrorKind(error));
      sharedMessageStore.error(m.agent_viewport_panel_failed());
    } finally {
      workspaceExitState = { type: 'idle' };
    }
  }

  $effect(() => {
    void [threadId, panel];
    reporter?.refresh();
  });

  onMount(() => {
    if (!root) throw new Error('Agent 浮层根节点尚未挂载');
    document.documentElement.classList.add('agent-viewport-overlay');
    document.body.classList.add('agent-viewport-overlay');
    reporter = installAgentViewportRegionReporter(root, publishRegions);
    return () => {
      reporter?.destroy();
      reporter = null;
      document.documentElement.classList.remove('agent-viewport-overlay');
      document.body.classList.remove('agent-viewport-overlay');
    };
  });
</script>

<div
  bind:this={root}
  class="agent-viewport-overlay-root pointer-events-none fixed inset-0 z-50 overflow-hidden text-text-primary"
  inert={workspaceExitState.type !== 'idle'}
>
  {#if surface.type === 'browser'}
    <AgentViewportBrowserToolbar
      {threadId}
      {surface}
      onRegionLayoutChange={() => reporter?.refresh()}
    />
  {/if}
  {#if panel === 'icon'}
    <AgentViewportCompactControl
      bind:placement={compactControlPlacement}
      geometry={DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY}
      class="rounded-full"
      ariaLabel={m.agent_viewport_expand_composer()}
      onActivate={() => void setPanel('composer')}
      onRegionLayoutChange={() => reporter?.refresh()}
      {morphSend}
      {morphReceive}
    >
      <span class="relative flex items-center justify-center">
        {#if activity.status === 'running'}
          <LoaderCircle
            size={24}
            class="animate-spin"
            aria-label={m.agent_viewport_composer_running()}
          />
        {:else}
          <MessageCircle size={24} strokeWidth={1.8} />
          {#if activity.status === 'unread'}
            <span
              class="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-accent"
              role="status"
              aria-label={m.agent_viewport_unread()}
            ></span>
          {/if}
        {/if}
      </span>
    </AgentViewportCompactControl>
  {:else if session}
    <AgentViewportSurface
      {threadId}
      {session}
      {sessions}
      {panel}
      onSetPanel={setPanel}
      onShrinkViewport={shrinkViewport}
      onReadingChange={(value) => (reading = value)}
      draft={drafts[threadId] ?? ''}
      onDraftChange={(value) => (drafts[threadId] = value)}
      {morphSend}
      {morphReceive}
    />
  {:else}
    <div
      data-agent-hit-region
      class="pointer-events-auto absolute right-3 bottom-[max(18px,var(--app-composer-safe-bottom))] left-3 rounded-[24px] border border-border-subtle bg-surface-translucent px-5 py-5 text-center text-sm text-text-muted shadow-[0_16px_45px_rgba(15,23,42,0.16)] backdrop-blur-2xl"
    >
      {m.agent_viewport_loading_session()}
    </div>
  {/if}
</div>

<script lang="ts">
  import { getContext } from 'svelte';
  import { SvgIcon, viewportPaneIconUrls } from '@ririv/icons';
  import { Popover } from '@ririv/shared-kit-svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { callNativeUiHost } from '$lib/appServer/runtime/dispatcher';
  import { isMock } from '$lib/bridge/mockMode';
  import { nativeEditorHost } from '$lib/bridge/nativeEditor.svelte';
  import { agentViewport } from '$lib/viewport/agentViewport.svelte';
  import { createViewportHeaderAnchor } from '$lib/viewport/agentViewportHeaderAnchor';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import {
    APP_ACTION_CONTROL_ICON_SIZE,
    APP_CHAT_HEADER_CONTROL_HEIGHT_CLASS,
    APP_HEADER_NEUTRAL_ICON_BUTTON_CLASS,
  } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';

  let { threadId }: { threadId: string } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  let button = $state<HTMLButtonElement>();
  let mockOpen = $state(false);
  let mockSnapshot = $state<string>();
  const native = $derived(nativeEditorHost.floatingChat);
  const presentation = $derived.by(() => {
    const state = agentViewport.state;
    if (state.type !== 'available' || state.presentation.type === 'full') return null;
    return state.presentation.threadId === threadId ? state.presentation : null;
  });
  const minimized = $derived(presentation?.type === 'minimized' ? presentation : null);

  const registerAnchor = createViewportHeaderAnchor(APP_ACTION_CONTROL_ICON_SIZE, (params) => {
    void callNativeUiHost('i-platform/workspace/header', params).catch((error) => {
      console.error('同步副屏标题栏位置失败', safeErrorKind(error));
    });
  });

  async function toggleTasks() {
    if (!isMock || native || !minimized || !button) return;
    try {
      mockOpen = !mockOpen;
      if (mockOpen) {
        mockSnapshot = undefined;
        const { dataUrl } = await bridge.rpc<{ dataUrl: string }>('i-platform/workspace/viewport/snapshot', { threadId });
        mockSnapshot = dataUrl;
      }
    } catch (error) {
      console.error('打开副屏任务失败', safeErrorKind(error));
      sharedMessageStore.error(m.agent_viewport_panel_failed());
    }
  }

  async function restoreMockWindow() {
    try {
      await bridge.rpc('i-platform/workspace/layout/set', { threadId, layout: 'windowed' });
      mockOpen = false;
    } catch (error) {
      console.error('恢复副屏小窗失败', safeErrorKind(error));
      sharedMessageStore.error(m.agent_viewport_panel_failed());
    }
  }
</script>

{#if presentation && (native || isMock)}
  <button
    use:registerAnchor={native ? threadId : null}
    bind:this={button}
    type="button"
    class="relative min-w-12 shrink-0 {native ? 'pointer-events-none' : 'max-md:pointer-events-auto'} {APP_HEADER_NEUTRAL_ICON_BUTTON_CLASS} {APP_CHAT_HEADER_CONTROL_HEIGHT_CLASS}"
    class:invisible={!minimized}
    disabled={native || !minimized}
    aria-hidden={native || !minimized}
    aria-haspopup="dialog"
    aria-label={minimized ? m.agent_viewport_header_tasks({ title: minimized.task.title }) : undefined}
    title={minimized?.task.title}
    data-agent-viewport-header
    onclick={toggleTasks}
  >
    {#if minimized && !native}
      {#if minimized.rearTaskType}
        <span class="task-bubble rear" aria-hidden="true">
          <span class="rear-glyph">
            <SvgIcon src={viewportPaneIconUrls[minimized.rearTaskType]} size={APP_ACTION_CONTROL_ICON_SIZE} />
          </span>
        </span>
      {/if}
      <span class="task-bubble" class:front={minimized.rearTaskType !== null} aria-hidden="true">
        <SvgIcon src={viewportPaneIconUrls[minimized.task.type]} size={APP_ACTION_CONTROL_ICON_SIZE} />
      </span>
    {/if}
  </button>
  {#if isMock && !native && minimized}
    <Popover isOpen={mockOpen} side="bottom" align="end" exclude={[button]} portalAnchor={button}
      onClose={() => (mockOpen = false)} class="grid w-40 gap-2 p-2">
      <button type="button" class="overflow-hidden rounded-control" aria-label={m.agent_viewport_header_restore()}
        onclick={restoreMockWindow}>
        {#if mockSnapshot}<img src={mockSnapshot} alt="" class="aspect-[.8] w-full object-contain" />{/if}
      </button>
    </Popover>
  {/if}
{/if}

<style>
  .task-bubble {
    position: absolute;
    top: 50%;
    left: 50%;
    display: grid;
    place-items: center;
    height: 100%;
    aspect-ratio: 1;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    background: var(--color-surface-glass);
    color: var(--color-text-secondary);
    box-shadow: 0 2px 5px rgb(0 0 0 / 20%);
    backdrop-filter: var(--glass-backdrop-filter);
  }
  .task-bubble.front { margin-left: -5px; }
  .task-bubble.rear { margin-left: 5px; }
  .rear-glyph {
    display: grid;
    opacity: 0.18;
  }
</style>

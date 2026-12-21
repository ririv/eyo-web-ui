<script lang="ts">
  import { getContext } from 'svelte';
  import { Ellipsis, Maximize2, Minus } from '@lucide/svelte';
  import { SvgIcon, viewportPaneIconUrls } from '@ririv/icons';
  import { drag, type DragOptions } from '@ririv/shared-kit';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import type { AgentViewportPresentation } from '$lib/viewport/agentViewport.svelte';
  import { agentViewportAndroidMockSnapshot, agentViewportMockSnapshot } from '$lib/viewport/agentViewportMock';
  import * as m from '$lib/paraglide/messages.js';

  let { viewport }: {
    viewport: Extract<AgentViewportPresentation, { type: 'windowed' | 'workspace' }>;
  } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  let width = $state(window.innerWidth);
  let height = $state(window.innerHeight);
  let anchor = $state({ x: 1, y: 0 });
  let dragOrigin = { x: 1, y: 0 };
  let moving = $state(false);
  let changing = $state(false);
  const windowed = $derived(viewport.type === 'windowed');
  const previewWidth = $derived(Math.min(280, Math.max(0, width - 24) * .72));
  const previewHeight = $derived(Math.min(460, Math.max(0, height - 24) * .66));
  const travelX = $derived(Math.max(1, width - 24 - previewWidth));
  const travelY = $derived(Math.max(1, height - 24 - previewHeight));

  async function setLayout(layout: 'windowed' | 'fullscreen' | 'minimized') {
    if (changing) return;
    changing = true;
    try {
      await bridge.rpc('i-platform/workspace/layout/set', {
        threadId: viewport.threadId, layout,
        ...(layout === 'fullscreen' ? { panel: viewport.panel } : {}),
      });
    } catch {
      sharedMessageStore.error(m.agent_viewport_panel_failed());
    } finally {
      changing = false;
    }
  }

  const shrinkGesture: DragOptions = {
    axis: 'y', slop: 8,
    onEnd: ({ deltaY }) => { if (deltaY >= 48) void setLayout('windowed'); },
  };
  const moveGesture: DragOptions = {
    slop: 5,
    onStart: () => { dragOrigin = { ...anchor }; moving = true; },
    onMove: ({ deltaX, deltaY }) => {
      anchor = {
        x: Math.max(0, Math.min(1, dragOrigin.x + deltaX / travelX)),
        y: Math.max(0, Math.min(1, dragOrigin.y + deltaY / travelY)),
      };
    },
    onEnd: () => { moving = false; },
    onCancel: () => { moving = false; },
  };
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

<!-- 示意画面模拟副屏自身的布局变化，不抓取或移动聊天页。 -->
<section
  aria-label={viewport.surface.title}
  data-agent-viewport-layout={windowed ? 'windowed' : 'fullscreen'}
  class="viewport-preview fixed z-40 flex flex-col overflow-hidden bg-surface"
  class:windowed
  class:moving
  style:left={windowed ? `${12 + anchor.x * travelX}px` : '0px'}
  style:top={windowed ? `${12 + anchor.y * travelY}px` : '0px'}
  style:width={windowed ? `${previewWidth}px` : '100%'}
  style:height={windowed ? `${previewHeight}px` : '100%'}
>
  {#if windowed}
    <div class="flex h-12 shrink-0 items-center border-b border-border-subtle">
      <span use:drag={moveGesture} class="flex h-full min-w-0 flex-1 touch-none cursor-grab items-center gap-2 px-3 text-sm active:cursor-grabbing">
        <span aria-hidden="true" class="flex shrink-0 items-center text-text-secondary">
          <SvgIcon src={viewportPaneIconUrls[viewport.surface.type]} size={16} />
        </span>
        <span class="truncate">{viewport.surface.title}</span>
      </span>
      <button type="button" class="grid size-12 shrink-0 place-items-center rounded-control hover:bg-surface-hover"
        aria-label={m.agent_viewport_window_minimize()} onclick={() => void setLayout('minimized')}>
        <Minus size={18} />
      </button>
      <button type="button" class="grid size-12 shrink-0 place-items-center rounded-control hover:bg-surface-hover"
        aria-label={m.agent_viewport_window_expand()} onclick={() => void setLayout('fullscreen')}>
        <Maximize2 size={18} />
      </button>
    </div>
  {:else}
    <button type="button"
      class="absolute top-[calc(var(--app-safe-area-top)+8px)] left-1/2 grid h-11 w-20 -translate-x-1/2 touch-none place-items-center rounded-control bg-surface-translucent text-text-primary"
      aria-label={m.agent_viewport_window_shrink()}
      onclick={() => void setLayout('windowed')} use:drag={shrinkGesture}>
      <Ellipsis size={20} strokeWidth={2.5} />
    </button>
  {/if}
  <img src={viewport.surface.type === 'android' ? agentViewportAndroidMockSnapshot : agentViewportMockSnapshot}
    alt="" draggable="false" class="min-h-0 w-full grow select-none object-cover" />
</section>

<style>
  .viewport-preview {
    transition: top 260ms ease-out, left 260ms ease-out, width 260ms ease-out,
      height 260ms ease-out, border-radius 260ms ease-out;
  }
  .viewport-preview.windowed {
    z-index: 80;
    border-radius: 16px;
    box-shadow: 0 10px 36px rgb(0 0 0 / 28%), 0 0 0 1px var(--color-border-subtle);
  }
  .viewport-preview.moving { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .viewport-preview { transition: none; }
  }
</style>

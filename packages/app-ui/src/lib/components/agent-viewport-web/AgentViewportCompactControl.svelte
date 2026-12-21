<script lang="ts">
  import { drag, type DragEventDetail } from '@ririv/shared-kit';
  import { onMount, tick, type Snippet } from 'svelte';
  import {
    clampAgentViewportCompactControlCenter,
    DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_PLACEMENT,
    placeAgentViewportCompactControl,
    resolveAgentViewportCompactControlCenter,
    type AgentViewportCompactControlGeometry,
    type AgentViewportCompactControlPlacement,
  } from '$lib/viewport/agentViewportCompactControl';
  import {
    AGENT_VIEWPORT_CONTROL_MORPH_KEY,
    type AgentViewportMorphTransition,
  } from './agentViewportMorph';
  import { readViewportFrame, type ViewportFrame } from '$lib/viewport/safeArea';

  let {
    placement = $bindable<AgentViewportCompactControlPlacement>(
      DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_PLACEMENT,
    ),
    geometry,
    ariaLabel,
    onActivate,
    onRegionLayoutChange,
    morphSend,
    morphReceive,
    class: className = '',
    children,
  }: {
    placement?: AgentViewportCompactControlPlacement;
    geometry: AgentViewportCompactControlGeometry;
    ariaLabel: string;
    onActivate: () => void;
    onRegionLayoutChange: () => void;
    morphSend: AgentViewportMorphTransition;
    morphReceive: AgentViewportMorphTransition;
    class?: string;
    children: Snippet;
  } = $props();

  let viewport = $state<ViewportFrame | null>(null);
  let center = $derived(
    viewport && viewport.width > 0 && viewport.height > 0
      ? resolveAgentViewportCompactControlCenter(
          placement,
          viewport.width,
          viewport.height,
          geometry,
          viewport.safeArea,
        )
      : null,
  );
  let dragSession: {
    startCenterX: number;
    startCenterY: number;
    moved: boolean;
  } | null = null;

  onMount(() => {
    viewport = readViewportFrame();
  });

  function handleViewportResize() {
    viewport = readViewportFrame();
    void tick().then(onRegionLayoutChange);
  }

  function beginDrag() {
    if (center === null) return;
    dragSession = {
      startCenterX: center.x,
      startCenterY: center.y,
      moved: false,
    };
  }

  function moveDrag(event: DragEventDetail) {
    const session = dragSession;
    if (!session) return;
    if (!session.moved && event.distance < 5) return;
    session.moved = true;
    const frame = readViewportFrame();
    const nextCenter = clampAgentViewportCompactControlCenter(
      {
        x: session.startCenterX + event.deltaX,
        y: session.startCenterY + event.deltaY,
      },
      frame.width,
      frame.height,
      geometry,
      frame.safeArea,
    );
    placement = {
      type: 'free',
      xRatio: nextCenter.x / frame.width,
      yRatio: nextCenter.y / frame.height,
    };
    viewport = frame;
    event.preventDefault();
  }

  function endDrag(event: DragEventDetail) {
    const session = dragSession;
    if (!session) return;
    dragSession = null;
    if (session.moved && center !== null) {
      const frame = readViewportFrame();
      placement = placeAgentViewportCompactControl(
        center,
        frame.width,
        frame.height,
        geometry,
        frame.safeArea,
      );
      void tick().then(onRegionLayoutChange);
      event.preventDefault();
    } else {
      onActivate();
    }
  }

  function cancelDrag() {
    const session = dragSession;
    if (!session) return;
    dragSession = null;
    if (session.moved) void tick().then(onRegionLayoutChange);
  }

  function handleClick(event: MouseEvent) {
    if (event.detail === 0) onActivate();
  }
</script>

<svelte:window onresize={handleViewportResize} />

{#if center}
  <div
    data-agent-hit-region
    class="agent-viewport-compact-control pointer-events-auto fixed z-[60] touch-none select-none"
    style:left={`${center.x - geometry.width / 2}px`}
    style:top={`${center.y - geometry.height / 2}px`}
    style:width={`${geometry.width}px`}
    style:height={`${geometry.height}px`}
    in:morphReceive|global={{ key: AGENT_VIEWPORT_CONTROL_MORPH_KEY }}
    out:morphSend|global={{ key: AGENT_VIEWPORT_CONTROL_MORPH_KEY }}
  >
    <button
      type="button"
      class="flex h-full w-full items-center justify-center bg-transparent text-text-secondary transition-[color,transform] duration-[var(--motion-fast)] outline-none focus-visible:ring-2 focus-visible:ring-accent/40 active:scale-90 can-hover:hover:text-text-primary {className}"
      aria-label={ariaLabel}
      aria-expanded="false"
      use:drag={{
        axis: 'both',
        pointerTypes: ['mouse', 'touch', 'pen'],
        onStart: beginDrag,
        onMove: moveDrag,
        onEnd: endDrag,
        onCancel: cancelDrag,
      }}
      onclick={handleClick}
    >
      {@render children()}
    </button>
  </div>
{/if}

<style>
  /* 聊天页拖到角落最小化返回时，由图标接住拖动预览的过渡。 */
  :global(html.agent-viewport-transitioning) .agent-viewport-compact-control {
    view-transition-name: agent-chat-window;
  }
</style>

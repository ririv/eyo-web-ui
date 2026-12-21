<script lang="ts">
  import CssLiquidGlassRenderer from './liquid-glass/CssLiquidGlassRenderer.svelte';
  import WebglLiquidGlassRenderer from './liquid-glass/WebglLiquidGlassRenderer.svelte';
  import type { LiquidGlassRenderer } from './liquid-glass/types';

  let {
    class: className = '',
    renderer = 'css',
    touchLifecycle = 'pointer',
    followPointer = true,
  }: {
    class?: string;
    renderer?: LiquidGlassRenderer;
    touchLifecycle?: 'pointer' | 'android-touch';
    followPointer?: boolean;
  } = $props();

  let surfaceElement = $state<HTMLDivElement>();
  let pointerX = $state(50);
  let pointerY = $state(0);
  let interactionEnergy = $state(0);
  let pendingPointer: { clientX: number; clientY: number } | null = null;
  let pointerFrameId: number | null = null;
  let releaseFrameId: number | null = null;
  let releaseStartedAt: number | null = null;
  let releaseStartEnergy = 0;

  const TOUCH_RELEASE_DURATION_MS = 150;

  function cancelReleaseAnimation() {
    if (releaseFrameId !== null) cancelAnimationFrame(releaseFrameId);
    releaseFrameId = null;
    releaseStartedAt = null;
  }

  function renderPointerPosition() {
    pointerFrameId = null;
    if (!surfaceElement || !pendingPointer) return;

    const rect = surfaceElement.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, pendingPointer.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, pendingPointer.clientY - rect.top));
    pointerX = rect.width > 0 ? (x / rect.width) * 100 : 50;
    pointerY = rect.height > 0 ? (y / rect.height) * 100 : 50;

    const outsideX = Math.max(
      rect.left - pendingPointer.clientX,
      0,
      pendingPointer.clientX - rect.right,
    );
    const outsideY = Math.max(
      rect.top - pendingPointer.clientY,
      0,
      pendingPointer.clientY - rect.bottom,
    );
    const distance = Math.hypot(outsideX, outsideY);
    interactionEnergy = Math.max(0, 1 - distance / 120);
  }

  function updateInteraction(clientX: number, clientY: number) {
    cancelReleaseAnimation();
    pendingPointer = { clientX, clientY };
    if (pointerFrameId === null) pointerFrameId = requestAnimationFrame(renderPointerPosition);
  }

  function handlePointerMove(event: PointerEvent) {
    if (touchLifecycle === 'android-touch' && event.pointerType === 'touch') return;
    updateInteraction(event.clientX, event.clientY);
  }

  function handleTouchMove(event: TouchEvent) {
    const touch = event.touches[0];
    if (touch) updateInteraction(touch.clientX, touch.clientY);
  }

  function clearInteraction() {
    pendingPointer = null;
    if (pointerFrameId !== null) cancelAnimationFrame(pointerFrameId);
    pointerFrameId = null;
    cancelReleaseAnimation();
    interactionEnergy = 0;
  }

  function renderTouchRelease(timestamp: number) {
    releaseFrameId = null;
    releaseStartedAt ??= timestamp;
    const progress = Math.min(1, (timestamp - releaseStartedAt) / TOUCH_RELEASE_DURATION_MS);
    const remainingEnergy = 1 - progress;
    interactionEnergy = releaseStartEnergy * remainingEnergy ** 3;
    if (progress < 1) {
      releaseFrameId = requestAnimationFrame(renderTouchRelease);
    } else {
      releaseStartedAt = null;
    }
  }

  function releaseTouchInteraction() {
    pendingPointer = null;
    if (pointerFrameId !== null) cancelAnimationFrame(pointerFrameId);
    pointerFrameId = null;
    cancelReleaseAnimation();
    if (interactionEnergy === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      interactionEnergy = 0;
      return;
    }
    releaseStartEnergy = interactionEnergy;
    releaseFrameId = requestAnimationFrame(renderTouchRelease);
  }

  function handleTouchEnd(event: TouchEvent) {
    if (event.touches.length === 0) releaseTouchInteraction();
  }

  function handlePointerEnd(event: PointerEvent) {
    if (touchLifecycle === 'pointer' && event.pointerType === 'touch') {
      releaseTouchInteraction();
    }
  }

  $effect(() => {
    if (!followPointer) return;
    const useTouchEvents = touchLifecycle === 'android-touch';
    window.addEventListener('pointerdown', handlePointerMove, { capture: true, passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerEnd, { capture: true, passive: true });
    window.addEventListener('pointercancel', handlePointerEnd, { capture: true, passive: true });
    if (useTouchEvents) {
      window.addEventListener('touchstart', handleTouchMove, { capture: true, passive: true });
      window.addEventListener('touchmove', handleTouchMove, { capture: true, passive: true });
      window.addEventListener('touchend', handleTouchEnd, { capture: true, passive: true });
      window.addEventListener('touchcancel', handleTouchEnd, { capture: true, passive: true });
    }
    document.documentElement.addEventListener('pointerleave', clearInteraction);
    return () => {
      window.removeEventListener('pointerdown', handlePointerMove, true);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd, true);
      window.removeEventListener('pointercancel', handlePointerEnd, true);
      if (useTouchEvents) {
        window.removeEventListener('touchstart', handleTouchMove, true);
        window.removeEventListener('touchmove', handleTouchMove, true);
        window.removeEventListener('touchend', handleTouchEnd, true);
        window.removeEventListener('touchcancel', handleTouchEnd, true);
      }
      document.documentElement.removeEventListener('pointerleave', clearInteraction);
      clearInteraction();
    };
  });
</script>

<div
  bind:this={surfaceElement}
  aria-hidden="true"
  class="liquid-glass-surface pointer-events-none absolute inset-0 overflow-hidden {className}"
  data-liquid-glass-renderer={renderer}
  style:--liquid-glass-pointer-x={`${pointerX}%`}
  style:--liquid-glass-pointer-y={`${pointerY}%`}
  style:--liquid-glass-energy={interactionEnergy}
>
  {#if renderer === 'css'}
    <CssLiquidGlassRenderer />
  {:else}
    <WebglLiquidGlassRenderer {pointerX} {pointerY} {interactionEnergy} />
  {/if}
</div>

<style>
  .liquid-glass-surface {
    --color-liquid-glass-background: var(--color-composer-background);
    --color-liquid-glass-highlight: rgb(255 255 255 / 0.56);
    --color-liquid-glass-sheen: rgb(255 255 255 / 0.32);
    --color-liquid-glass-edge-light: rgb(255 255 255 / 0.62);
    --color-liquid-glass-edge-shade: rgb(15 23 42 / 0.13);
    --liquid-glass-backdrop-filter: blur(16px) saturate(180%) contrast(104%);
    --liquid-glass-shadow: 0 12px 34px -24px rgb(15 23 42 / 0.42);

    isolation: isolate;
    background: var(--color-liquid-glass-background);
    backdrop-filter: var(--liquid-glass-backdrop-filter);
    box-shadow:
      inset 0 1px 0 var(--color-liquid-glass-edge-light),
      inset 0 -1px 0 var(--color-liquid-glass-edge-shade),
      var(--liquid-glass-shadow);
  }

  :global(.dark) .liquid-glass-surface {
    --color-liquid-glass-highlight: rgb(255 255 255 / 0.18);
    --color-liquid-glass-sheen: rgb(255 255 255 / 0.12);
    --color-liquid-glass-edge-light: rgb(255 255 255 / 0.2);
    --color-liquid-glass-edge-shade: rgb(0 0 0 / 0.3);
    --liquid-glass-backdrop-filter: blur(16px) saturate(175%) contrast(108%);
    --liquid-glass-shadow: 0 14px 38px -24px rgb(0 0 0 / 0.78);
  }
</style>

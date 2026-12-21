<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Snippet } from 'svelte';

  let {
    title,
    actions,
    copyAction,
    children,
  }: {
    title: Snippet;
    actions?: Snippet;
    copyAction?: Snippet;
    children: Snippet;
  } = $props();

  let root = $state<HTMLDivElement>();
  const touchMoveThreshold = 8;
  const touchCopyVisibleMs = 2500;
  let touchCopyActive = $state(false);
  let touchPointerId: number | null = null;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchMoved = false;
  let touchCopyTimer: number | undefined;

  function clearTouchCopyTimer() {
    if (touchCopyTimer !== undefined) window.clearTimeout(touchCopyTimer);
    touchCopyTimer = undefined;
  }

  function hideTouchCopy() {
    clearTouchCopyTimer();
    touchCopyActive = false;
  }

  function showTouchCopy() {
    if (!copyAction) return;
    clearTouchCopyTimer();
    touchCopyActive = true;
    touchCopyTimer = window.setTimeout(hideTouchCopy, touchCopyVisibleMs);
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.pointerType === 'mouse' || !copyAction) return;
    touchPointerId = event.pointerId;
    touchStartX = event.clientX;
    touchStartY = event.clientY;
    touchMoved = false;
  }

  function handlePointerMove(event: PointerEvent) {
    if (event.pointerId !== touchPointerId) return;
    if (
      Math.abs(event.clientX - touchStartX) > touchMoveThreshold ||
      Math.abs(event.clientY - touchStartY) > touchMoveThreshold
    ) {
      touchMoved = true;
    }
  }

  function handlePointerUp(event: PointerEvent) {
    if (event.pointerId !== touchPointerId) return;
    if (!touchMoved) showTouchCopy();
    touchPointerId = null;
  }

  function handlePointerCancel(event: PointerEvent) {
    if (event.pointerId === touchPointerId) touchPointerId = null;
  }

  function handleOutsidePointerDown(event: PointerEvent) {
    if (!touchCopyActive || root?.contains(event.target as Node)) return;
    hideTouchCopy();
  }

  onDestroy(clearTouchCopyTimer);
</script>

<svelte:window onpointerdown={handleOutsidePointerDown} />

<div
  bind:this={root}
  role="group"
  class="code-surface not-prose group relative w-full max-w-full overflow-hidden rounded-lg bg-[var(--color-code-block-surface)] ring-1 ring-[var(--color-code-block-surface-border)] [backdrop-filter:var(--code-block-surface-backdrop-filter)] [-webkit-backdrop-filter:var(--code-block-surface-backdrop-filter)] {touchCopyActive
    ? 'is-touch-copy-active'
    : ''}"
  onpointerdown={handlePointerDown}
  onpointermove={handlePointerMove}
  onpointerup={handlePointerUp}
  onpointercancel={handlePointerCancel}
>
  <div class="flex min-w-0 items-center gap-2 px-3 py-1 text-text-tertiary">
    <div class="min-w-0 flex-1">
      {@render title()}
    </div>
    {#if actions || copyAction}
      <div class="flex shrink-0 items-center gap-2">
        {@render actions?.()}
        {#if copyAction}
          <span class="code-surface-copy-action">
            {@render copyAction()}
          </span>
        {/if}
      </div>
    {/if}
  </div>
  {@render children()}
</div>

<style>
  .code-surface-copy-action {
    pointer-events: none;
    opacity: 0;
    transition: opacity var(--motion-fast);
  }

  @media (hover: hover) and (pointer: fine) {
    .code-surface:hover .code-surface-copy-action {
      pointer-events: auto;
      opacity: 1;
    }
  }

  .code-surface.is-touch-copy-active .code-surface-copy-action,
  .code-surface:focus-within .code-surface-copy-action {
    pointer-events: auto;
    opacity: 1;
  }
</style>

<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';
  import CopyButton from '../ui/CopyButton.svelte';
  import { AGENT_EVENT_DETAIL_DIVIDER_CLASS } from './styles.js';

  let {
    children, label, copyLabel, copyContent = null,
    divided = false, class: className = '', contentClass = '',
  }: {
    children: Snippet;
    label: string;
    copyLabel: string;
    copyContent?: string | null;
    divided?: boolean;
    class?: string;
    contentClass?: string;
  } = $props();

  let rowElement: HTMLDivElement;
  let touchCopyActive = $state(false);
  let press: { id: number; x: number; y: number; at: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function hideTouchCopy() {
    clearTimeout(timer);
    touchCopyActive = false;
  }

  function dismiss() {
    press = null;
    hideTouchCopy();
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.pointerType === 'mouse' || !copyContent || !event.isPrimary) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp };
  }

  function handlePointerMove(event: PointerEvent) {
    if (press?.id !== event.pointerId) return;
    if (Math.abs(event.clientX - press.x) > 8 || Math.abs(event.clientY - press.y) > 8) dismiss();
  }

  function handlePointerUp(event: PointerEvent) {
    if (press?.id !== event.pointerId) return;
    const elapsed = event.timeStamp - press.at;
    press = null;
    // 长按留给系统选字，不把长按松手当成轻点。
    if (elapsed >= 450 || document.getSelection()?.isCollapsed === false) return;
    clearTimeout(timer);
    touchCopyActive = true;
    timer = setTimeout(hideTouchCopy, 2500);
  }

  function handlePointerCancel(event: PointerEvent) {
    if (press?.id === event.pointerId) dismiss();
  }

  function handleOutsidePointerDown(event: PointerEvent) {
    if (touchCopyActive && !rowElement.contains(event.target as Node)) dismiss();
  }

  function handleScroll() {
    if (touchCopyActive || press) dismiss();
  }

  function handleSelectionChange() {
    const selection = document.getSelection();
    if (selection && !selection.isCollapsed && rowElement.contains(selection.anchorNode)) dismiss();
  }

  onDestroy(() => clearTimeout(timer));
</script>

<svelte:window onpointerdown={handleOutsidePointerDown} onscrollcapture={handleScroll} />
<svelte:document onselectionchange={handleSelectionChange} />

<div
  bind:this={rowElement}
  role="group"
  aria-label={label}
  class="terminal-block-row min-w-0 {divided ? AGENT_EVENT_DETAIL_DIVIDER_CLASS : ''} {className}"
  class:is-touch-copy-active={touchCopyActive}
  onpointerdown={handlePointerDown}
  onpointermove={handlePointerMove}
  onpointerup={handlePointerUp}
  onpointercancel={handlePointerCancel}
  oncontextmenu={dismiss}
>
  <div class="relative min-w-0 {contentClass}">
    {@render children()}
    {#if copyContent}
      <span class="terminal-block-row-copy absolute -top-1 -right-2 z-10">
        <CopyButton content={copyContent} title={copyLabel} />
      </span>
    {/if}
  </div>
</div>

<style>
  .terminal-block-row-copy {
    --copy-button-width: 32px;
    --copy-button-height: 32px;
    opacity: 0;
    pointer-events: none;
    transition: opacity var(--motion-fast);
  }

  .terminal-block-row.is-touch-copy-active .terminal-block-row-copy,
  .terminal-block-row-copy:has(:focus-visible) {
    opacity: 1;
    pointer-events: auto;
  }

  @media (hover: hover) and (pointer: fine) {
    .terminal-block-row-copy {
      --copy-button-width: 26px;
      --copy-button-height: 26px;
    }

    .terminal-block-row:hover .terminal-block-row-copy,
    .terminal-block-row:focus-within .terminal-block-row-copy {
      opacity: 1;
      pointer-events: auto;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .terminal-block-row-copy { transition: none; }
  }
</style>

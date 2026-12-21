<script lang="ts">
  import { drag, type DragEventDetail } from '@ririv/shared-kit';
  import { onDestroy, tick } from 'svelte';
  import { GripVertical, Trash2 } from '@lucide/svelte';
  import type { QueuedConversationTurn } from '@ririv/codex-api-adapter';
  import * as m from '$lib/paraglide/messages.js';
  import { queuedConversationTurnText } from '../../../conversation/conversationQueue.svelte';
  import ComposerModeBar from './ComposerModeBar.svelte';
  import { OverlayScrollbar } from '@ririv/agent-ui';
  import {
    CHAT_ATTENTION_INDICATOR_CLASS,
    CHAT_ATTENTION_SELECTED_CLASS,
    CHAT_ATTENTION_TEXT_CLASS,
  } from '@ririv/agent-ui';

  let {
    entries,
    activeQueuedSubmissionId,
    onSelect,
    onRemove,
    onReorder,
    onClose,
  }: {
    entries: QueuedConversationTurn[];
    activeQueuedSubmissionId: string;
    onSelect: (entry: QueuedConversationTurn) => void;
    onRemove: () => void;
    onReorder: (queuedSubmissionIds: string[]) => void;
    onClose: () => void;
  } = $props();

  let queueListElement = $state<HTMLDivElement>();
  let queueListContentElement = $state<HTMLDivElement>();
  const queueListControlId = $props.id();
  let draggedEntryId = $state<string | null>(null);
  let dropIndex = $state<number | null>(null);
  let dragPointer: { clientX: number; clientY: number } | null = null;
  let autoScrollFrameId: number | null = null;

  const AUTO_SCROLL_EDGE_SIZE = 32;
  const AUTO_SCROLL_MAX_STEP = 12;

  function updateDropIndex(clientX: number, clientY: number) {
    if (!draggedEntryId || !queueListElement) return;
    const listRect = queueListElement.getBoundingClientRect();
    if (clientY < listRect.top || clientY > listRect.bottom) {
      dropIndex = null;
      return;
    }

    const gaps = Array.from(
      queueListElement.querySelectorAll<HTMLElement>('[data-queue-drop-index]'),
    );
    if (gaps.length === 0) {
      dropIndex = null;
      return;
    }

    const closestGap = gaps.reduce((closest, gap) => {
      const closestRect = closest.getBoundingClientRect();
      const gapRect = gap.getBoundingClientRect();
      const closestDistance = Math.abs(clientX - (closestRect.left + closestRect.width / 2));
      const gapDistance = Math.abs(clientX - (gapRect.left + gapRect.width / 2));
      return gapDistance < closestDistance ? gap : closest;
    });
    dropIndex = Number(closestGap.dataset.queueDropIndex);
  }

  function stopAutoScroll() {
    if (autoScrollFrameId !== null) cancelAnimationFrame(autoScrollFrameId);
    autoScrollFrameId = null;
  }

  function runAutoScroll() {
    autoScrollFrameId = null;
    if (!draggedEntryId || !dragPointer || !queueListElement) return;

    const listRect = queueListElement.getBoundingClientRect();
    if (dragPointer.clientY < listRect.top || dragPointer.clientY > listRect.bottom) return;

    let scrollStep = 0;
    if (dragPointer.clientX < listRect.left + AUTO_SCROLL_EDGE_SIZE) {
      const intensity = Math.min(
        1,
        (listRect.left + AUTO_SCROLL_EDGE_SIZE - dragPointer.clientX) / AUTO_SCROLL_EDGE_SIZE,
      );
      scrollStep = -AUTO_SCROLL_MAX_STEP * intensity;
    } else if (dragPointer.clientX > listRect.right - AUTO_SCROLL_EDGE_SIZE) {
      const intensity = Math.min(
        1,
        (dragPointer.clientX - (listRect.right - AUTO_SCROLL_EDGE_SIZE)) / AUTO_SCROLL_EDGE_SIZE,
      );
      scrollStep = AUTO_SCROLL_MAX_STEP * intensity;
    }

    if (scrollStep === 0) return;
    const previousScrollLeft = queueListElement.scrollLeft;
    queueListElement.scrollLeft += scrollStep;
    if (queueListElement.scrollLeft === previousScrollLeft) return;

    updateDropIndex(dragPointer.clientX, dragPointer.clientY);
    autoScrollFrameId = requestAnimationFrame(runAutoScroll);
  }

  function scheduleAutoScroll() {
    if (autoScrollFrameId === null) autoScrollFrameId = requestAnimationFrame(runAutoScroll);
  }

  function startDragging(event: DragEventDetail, entryId: string) {
    event.preventDefault();
    draggedEntryId = entryId;
    dropIndex = null;
    dragPointer = { clientX: event.x, clientY: event.y };
    updateDropIndex(event.x, event.y);
    scheduleAutoScroll();
  }

  function moveDragging(event: DragEventDetail) {
    if (!draggedEntryId) return;
    dragPointer = { clientX: event.x, clientY: event.y };
    updateDropIndex(event.x, event.y);
    scheduleAutoScroll();
    event.preventDefault();
  }

  function finishDragging() {
    const sourceEntryId = draggedEntryId;
    const targetIndex = dropIndex;
    stopAutoScroll();
    draggedEntryId = null;
    dropIndex = null;
    dragPointer = null;
    if (!sourceEntryId || targetIndex === null) return;
    const reordered = [...entries];
    const sourceIndex = reordered.findIndex((entry) => entry.id === sourceEntryId);
    if (sourceIndex < 0) return;
    const [moved] = reordered.splice(sourceIndex, 1);
    const insertionIndex = targetIndex > sourceIndex ? targetIndex - 1 : targetIndex;
    reordered.splice(insertionIndex, 0, moved);
    onReorder(reordered.map((entry) => entry.id));
  }

  function cancelDragging() {
    stopAutoScroll();
    draggedEntryId = null;
    dropIndex = null;
    dragPointer = null;
  }

  function revealActiveEntry(activeEntryId: string) {
    const list = queueListElement;
    if (!list) return;
    const activeEntry = Array.from(
      list.querySelectorAll<HTMLElement>('[data-queue-entry-id]'),
    ).find((entry) => entry.dataset.queueEntryId === activeEntryId);
    if (!activeEntry) return;

    const listRect = list.getBoundingClientRect();
    const entryRect = activeEntry.getBoundingClientRect();
    const edgeInset = 4;
    let nextScrollLeft: number | null = null;

    if (entryRect.left < listRect.left + edgeInset) {
      nextScrollLeft = list.scrollLeft + entryRect.left - listRect.left - edgeInset;
    } else if (entryRect.right > listRect.right - edgeInset) {
      nextScrollLeft = list.scrollLeft + entryRect.right - listRect.right + edgeInset;
    }

    if (nextScrollLeft === null) return;
    list.scrollTo({ left: Math.max(0, nextScrollLeft), behavior: 'smooth' });
  }

  $effect(() => {
    const activeEntryId = activeQueuedSubmissionId;
    const list = queueListElement;
    if (!list) return;
    void tick().then(() => revealActiveEntry(activeEntryId));
  });

  onDestroy(stopAutoScroll);
</script>

{#snippet dropGap(index: number)}
  <span data-queue-drop-index={index} class="relative h-6 w-1 shrink-0" aria-hidden="true">
    {#if draggedEntryId && dropIndex === index}
      <span
        class="pointer-events-none absolute top-1/2 left-1/2 h-5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-sm {CHAT_ATTENTION_INDICATOR_CLASS}"
      ></span>
    {/if}
  </span>
{/snippet}

<ComposerModeBar tone="attention" {onClose}>
  <span class="shrink-0 text-xs font-semibold tabular-nums {CHAT_ATTENTION_TEXT_CLASS}">
    {m.chat_queue_summary({ count: entries.length })}
  </span>
  <div class="relative min-w-0 flex-1">
    <div
      bind:this={queueListElement}
      id={queueListControlId}
      role="tablist"
      class="overlay-scrollbar-target min-w-0 overflow-x-auto"
    >
      <div bind:this={queueListContentElement} class="flex min-w-max items-center py-0.5">
        {#each entries as entry, index (entry.id)}
          {@render dropGap(index)}
          <div
            data-queue-entry-id={entry.id}
            class="relative flex h-6 max-w-32 shrink-0 items-center rounded-lg transition-[color,background-color,opacity] {entry.id ===
            activeQueuedSubmissionId
              ? CHAT_ATTENTION_SELECTED_CLASS
              : 'text-text-muted hover:bg-surface-hover'} {draggedEntryId ===
            entry.id
              ? 'opacity-45'
              : ''}"
          >
            <button
              type="button"
              class="flex h-6 w-5 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
              title={m.chat_queue_reorder()}
              aria-label={m.chat_queue_reorder()}
              use:drag={{
                axis: 'x',
                pointerTypes: ['mouse', 'touch', 'pen'],
                onStart: (event) => startDragging(event, entry.id),
                onMove: moveDragging,
                onEnd: finishDragging,
                onCancel: cancelDragging,
              }}
            >
              <GripVertical size={11} />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entry.id === activeQueuedSubmissionId}
              class="min-w-0 flex-1 truncate pr-2 text-left text-[11px]"
              onclick={() => onSelect(entry)}
            >
              {queuedConversationTurnText(entry) || m.chat_queue_attachment_message()}
            </button>
          </div>
        {/each}
        {@render dropGap(entries.length)}
      </div>
    </div>
    <OverlayScrollbar
      container={queueListElement}
      content={queueListContentElement}
      controls={queueListControlId}
      label={m.chat_queue_summary({ count: entries.length })}
      orientation="horizontal"
      mode="indicator"
    />
  </div>
  <button
    type="button"
    class="hover:text-danger flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-hover"
    title={m.chat_queue_remove()}
    aria-label={m.chat_queue_remove()}
    onclick={onRemove}
  >
    <Trash2 size={13} />
  </button>
</ComposerModeBar>

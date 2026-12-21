<script lang="ts" generics="Item extends { id: string; name: string }">
  import { onDestroy, tick, type Snippet } from 'svelte';
  import { flip } from 'svelte/animate';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import { drag, type DragEventDetail, type DragPointerType } from '@ririv/shared-kit';
  import { GripVertical } from '@lucide/svelte';
  import DragPreview from '$lib/components/ui/DragPreview.svelte';
  import { moveListItem } from '$lib/settings/moveListItem';
  import { APP_INTERACTIVE_TRANSITION_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';

  let {
    rows,
    label,
    role = 'group',
    disabled = false,
    dividers = false,
    row,
    previewIcon,
    onReorder,
  }: {
    rows: readonly Item[];
    label: string;
    role?: 'group' | 'radiogroup';
    disabled?: boolean;
    dividers?: boolean;
    row: Snippet<[Item, Snippet]>;
    previewIcon?: Snippet<[Item]>;
    onReorder: (ids: string[]) => void;
  } = $props();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  type SortState =
    | { type: 'idle' }
    | {
        type: 'dragging';
        sourceId: string;
        targetId: string;
        pointer: { x: number; y: number; type: DragPointerType };
      };
  let sorting = $state<SortState>({ type: 'idle' });
  const sourceIndex = $derived(
    rows.findIndex((row) => sorting.type === 'dragging' && row.id === sorting.sourceId),
  );
  const source = $derived(rows[sourceIndex]);
  let list: HTMLDivElement;
  let announcement = $state('');
  let scrollPort: HTMLElement | null = null;
  let frame: number | null = null;
  let disposed = false;

  function cancel() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    scrollPort = null;
    sorting = { type: 'idle' };
  }

  function updateTarget() {
    if (sorting.type !== 'dragging') return;
    const { pointer } = sorting;
    const rect = list.getBoundingClientRect();
    if (pointer.x < rect.left || pointer.x > rect.right) return;
    const items = [...list.querySelectorAll<HTMLElement>('[data-settings-sort-row]')];
    let target = items[sourceIndex];
    // 指针越过相邻行的中线才改变落点，拿起后在原行内微移不会意外排序。
    for (const [index, item] of items.entries()) {
      if (index === sourceIndex) continue;
      const box = item.getBoundingClientRect();
      const center = box.top + box.height / 2;
      if (index < sourceIndex && pointer.y < center) {
        target = item;
        break;
      }
      if (index > sourceIndex && pointer.y >= center) target = item;
    }
    if (target?.dataset.settingsSortRow && target.dataset.settingsSortRow !== sorting.targetId) {
      sorting.targetId = target.dataset.settingsSortRow;
    }
  }

  function autoScroll() {
    frame = null;
    if (sorting.type !== 'dragging' || !scrollPort) return;
    const { pointer } = sorting;
    const rect = scrollPort.getBoundingClientRect();
    const step =
      pointer.y < rect.top + 40
        ? -Math.min(12, (rect.top + 40 - pointer.y) / 3)
        : pointer.y > rect.bottom - 40
          ? Math.min(12, (pointer.y - rect.bottom + 40) / 3)
          : 0;
    if (step) {
      scrollPort.scrollTop += step;
      updateTarget();
    }
    frame = requestAnimationFrame(autoScroll);
  }

  function start(event: DragEventDetail, id: string) {
    event.preventDefault();
    sorting = {
      type: 'dragging',
      sourceId: id,
      targetId: id,
      pointer: { x: event.x, y: event.y, type: event.pointerType },
    };
    updateTarget();
    // 只滚动当前设置内容的滚动容器，不让正文或整页跟随拖动。
    for (let parent = list.parentElement; parent; parent = parent.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) {
        scrollPort = parent;
        break;
      }
    }
    frame = requestAnimationFrame(autoScroll);
  }

  function move(event: DragEventDetail) {
    if (sorting.type !== 'dragging') return;
    event.preventDefault();
    sorting.pointer.x = event.x;
    sorting.pointer.y = event.y;
    updateTarget();
  }

  function commit(sourceId: string, targetId: string) {
    if (disabled || sourceId === targetId) return;
    const source = rows.find((row) => row.id === sourceId);
    if (!source || !rows.some((row) => row.id === targetId)) return;
    const order = moveListItem(
      rows.map((row) => row.id),
      sourceId,
      targetId,
    );
    onReorder(order);
    void tick().then(() => {
      if (disposed) return;
      const position = order.indexOf(sourceId);
      if (rows[position]?.id === sourceId) {
        announcement = m.settings_list_order_changed({ name: source.name, position: position + 1 });
      }
      const row = [...list.querySelectorAll<HTMLElement>('[data-settings-sort-row]')].find(
        (row) => row.dataset.settingsSortRow === sourceId,
      );
      row
        ?.querySelector<HTMLButtonElement>('[data-settings-sort-handle]')
        ?.focus({ preventScroll: true });
    });
  }

  function finish() {
    const completed = sorting;
    cancel();
    if (completed.type === 'dragging') commit(completed.sourceId, completed.targetId);
  }

  function keydown(event: KeyboardEvent, index: number) {
    if (event.key === 'Escape') {
      cancel();
      return;
    }
    const target =
      event.key === 'ArrowUp'
        ? index - 1
        : event.key === 'ArrowDown'
          ? index + 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? rows.length - 1
              : null;
    if (target === null) return;
    event.preventDefault();
    if (target >= 0 && target < rows.length) commit(rows[index].id, rows[target].id);
  }

  $effect(() => {
    if (disabled) cancel();
  });
  onDestroy(() => {
    disposed = true;
    cancel();
  });
</script>

<div bind:this={list} {role} aria-label={label}>
  <span class="sr-only" role="status" aria-live="polite">{announcement}</span>
  {#each rows as item, index (item.id)}
    <div
      data-settings-sort-row={item.id}
      animate:flip={{ duration: reducedMotion.matches ? 0 : 180 }}
      class="relative {sorting.type === 'dragging' && sorting.sourceId === item.id
        ? 'opacity-50'
        : ''}"
      class:row-divider={dividers}
    >
      {#if sorting.type === 'dragging' && sorting.sourceId !== item.id && sorting.targetId === item.id}
        <span
          aria-hidden="true"
          class="pointer-events-none absolute inset-x-3 z-10 h-0.5 rounded-full bg-text-muted {sourceIndex >
          index
            ? 'top-0'
            : 'bottom-0'}"
        ></span>
      {/if}
      {#snippet handle()}
        <button
          type="button"
          data-settings-sort-handle
          class="touch-target flex h-8 w-8 items-center justify-center rounded-control bg-transparent text-text-muted {APP_INTERACTIVE_TRANSITION_CLASS} touch-none enabled:cursor-grab enabled:hover:text-text-primary enabled:active:cursor-grabbing"
          disabled={disabled || rows.length < 2}
          aria-label={m.settings_list_reorder_named({ name: item.name })}
          title={m.settings_list_reorder_hint()}
          onkeydown={(event) => keydown(event, index)}
          use:drag={{
            enabled: !disabled && rows.length > 1,
            axis: 'y',
            slop: 4,
            onStart: (event) => start(event, item.id),
            onMove: move,
            onEnd: finish,
            onCancel: cancel,
          }}><GripVertical size={16} /></button
        >
      {/snippet}
      {@render row(item, handle)}
    </div>
  {/each}
</div>

{#if sorting.type === 'dragging' && source}
  <DragPreview pointer={sorting.pointer}>
    {@render previewIcon?.(source)}
    <span class="min-w-0 truncate">{source.name}</span>
  </DragPreview>
{/if}

<style>
  .row-divider:not(:last-child)::after {
    position: absolute;
    inset-inline: var(--settings-group-inline-inset);
    bottom: 0;
    height: 1px;
    pointer-events: none;
    content: '';
    background: var(--color-border-subtle);
  }
</style>

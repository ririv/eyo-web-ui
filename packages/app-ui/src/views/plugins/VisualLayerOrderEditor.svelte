<script lang="ts">
  import { GripVertical, Layers3 } from '@lucide/svelte';
  import { IconButton } from '@ririv/shared-kit-svelte';
  import { UiSlot, type UiListSlotEntryReference } from '@ririv/app-plugin-runtime';
  import type { VisualLayerOrderGroup, VisualLayerSlot } from '$lib/plugins/visualLayerOrder';
  import * as m from '$lib/paraglide/messages.js';
  import PluginList from './PluginList.svelte';

  let {
    groups,
    onMove,
  }: {
    groups: VisualLayerOrderGroup[];
    onMove: (name: VisualLayerSlot, entry: UiListSlotEntryReference, toIndex: number) => void;
  } = $props();

  type DragState = Readonly<{
    pointerId: number;
    name: VisualLayerSlot;
    entry: UiListSlotEntryReference;
    fromIndex: number;
    targetIndex: number;
  }>;

  let drag = $state<DragState | null>(null);

  function startDrag(
    event: PointerEvent,
    name: VisualLayerSlot,
    entry: UiListSlotEntryReference,
    index: number,
  ): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag = { pointerId: event.pointerId, name, entry, fromIndex: index, targetIndex: index };
    event.preventDefault();
  }

  function updateDrag(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const row = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-layer-drag-index]');
    if (!row || row.dataset.layerSlot !== drag.name) return;
    const targetIndex = Number(row.dataset.layerDragIndex);
    if (!Number.isInteger(targetIndex) || targetIndex === drag.targetIndex) return;
    drag = { ...drag, targetIndex };
  }

  function finishDrag(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const completed = drag;
    drag = null;
    if (completed.fromIndex !== completed.targetIndex) {
      onMove(completed.name, completed.entry, completed.targetIndex);
    }
  }

  function cancelDrag(event: PointerEvent): void {
    if (drag?.pointerId === event.pointerId) drag = null;
  }

  function handleDragKeydown(
    event: KeyboardEvent,
    name: VisualLayerSlot,
    entry: UiListSlotEntryReference,
    index: number,
    entryCount: number,
  ): void {
    const toIndex =
      event.key === 'ArrowUp' ? index - 1 : event.key === 'ArrowDown' ? index + 1 : null;
    if (toIndex === null || toIndex < 0 || toIndex >= entryCount) return;
    event.preventDefault();
    onMove(name, entry, toIndex);
  }

  function slotLabel(name: VisualLayerSlot): string {
    switch (name) {
      case UiSlot.ShellBackground:
        return m.plugins_layer_shell_background();
      case UiSlot.MainContentBackground:
        return m.plugins_layer_main_content_background();
    }
  }
</script>

{#if groups.length > 0}
  <section class="space-y-3">
    <div class="flex items-start gap-2 px-1">
      <Layers3 class="mt-0.5 shrink-0 text-text-muted" size={17} />
      <div>
        <h2 class="text-sm font-semibold text-text-primary">{m.plugins_layer_order_title()}</h2>
        <p class="mt-0.5 text-xs leading-5 text-text-muted">
          {m.plugins_layer_order_description()}
        </p>
      </div>
    </div>

    {#each groups as group (group.name)}
      <div>
        <h3 class="px-3 py-2 text-xs font-medium text-text-primary">{slotLabel(group.name)}</h3>
        <PluginList label={slotLabel(group.name)}>
          {#each group.entries as entry, index (`${entry.reference.pluginId}:${entry.reference.entryId}`)}
            <div
              class="flex min-h-14 items-center gap-3 rounded-list-row px-3 py-2 transition-colors {drag?.name ===
                group.name && drag.targetIndex === index
                ? 'bg-surface-hover'
                : ''} {drag?.name === group.name && drag.fromIndex === index ? 'opacity-60' : ''}"
              data-layer-slot={group.name}
              data-layer-drag-index={index}
            >
              <div class="min-w-0 flex-1">
                <div class="truncate text-sm font-medium text-text-primary">{entry.pluginName}</div>
              </div>
              <IconButton
                size="md"
                class="!cursor-grab touch-none active:!cursor-grabbing"
                ariaLabel={m.plugins_layer_drag()}
                onpointerdown={(event: PointerEvent) =>
                  startDrag(event, group.name, entry.reference, index)}
                onpointermove={updateDrag}
                onpointerup={finishDrag}
                onpointercancel={cancelDrag}
                onkeydown={(event: KeyboardEvent) =>
                  handleDragKeydown(
                    event,
                    group.name,
                    entry.reference,
                    index,
                    group.entries.length,
                  )}
              >
                <GripVertical size={17} />
              </IconButton>
            </div>
          {/each}
        </PluginList>
      </div>
    {/each}
  </section>
{/if}

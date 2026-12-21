<script lang="ts">
  import type { UiListSlotEntryReference } from '@ririv/app-plugin-runtime';
  import type { VisualLayerOrderGroup, VisualLayerSlot } from '$lib/plugins/visualLayerOrder';
  import VisualLayerOrderEditor from './VisualLayerOrderEditor.svelte';

  let { groups, onMove }: {
    groups: VisualLayerOrderGroup[];
    onMove: (name: VisualLayerSlot, entry: UiListSlotEntryReference, toIndex: number) => void;
  } = $props();
</script>

<div class="space-y-6">
  <VisualLayerOrderEditor {groups} {onMove} />
</div>

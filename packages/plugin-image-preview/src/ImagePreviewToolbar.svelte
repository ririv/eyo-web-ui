<script lang="ts">
  import { Focus, RotateCcw, RotateCw, Scan, X, ZoomIn, ZoomOut } from '@lucide/svelte';
  import * as m from './paraglide/messages.js';

  let { zoomIn, zoomOut, rotateLeft, rotateRight, resetView, showActualSize,
    atMinimum, atMaximum, actualSizeAvailable, onClose, mode }: {
    zoomIn: () => void;
    zoomOut: () => void;
    rotateLeft: () => void;
    rotateRight: () => void;
    resetView: () => void;
    showActualSize: () => void;
    atMinimum: boolean;
    atMaximum: boolean;
    actualSizeAvailable: boolean;
    onClose?: () => void;
    mode: 'inline' | 'fullscreen';
  } = $props();

  const controls = $derived([
    { Icon: ZoomOut, label: m.image_viewer_zoom_out(), action: zoomOut, disabled: atMinimum },
    { Icon: ZoomIn, label: m.image_viewer_zoom_in(), action: zoomIn, disabled: atMaximum },
    { Icon: Focus, label: m.image_viewer_actual_size(), action: showActualSize, disabled: !actualSizeAvailable },
    { Icon: Scan, label: m.image_viewer_reset(), action: resetView, disabled: false },
    { Icon: RotateCcw, label: m.image_viewer_rotate_left(), action: rotateLeft, disabled: false },
    { Icon: RotateCw, label: m.image_viewer_rotate_right(), action: rotateRight, disabled: false },
    ...(onClose ? [{ Icon: X, label: m.image_viewer_close(), action: onClose, disabled: false }] : []),
  ]);
</script>

<div class="flex w-fit max-w-full flex-wrap justify-end rounded-full p-0.5
  {mode === 'fullscreen' ? 'bg-black/35 text-white ring-1 ring-white/10 backdrop-blur-xl' : 'bg-surface-base text-text-secondary'}">
  {#each controls as { Icon, label, action, disabled } (Icon)}
    <button type="button" class="flex size-10 items-center justify-center rounded-full hover:bg-current/10 disabled:pointer-events-none disabled:opacity-35"
      onclick={action} aria-label={label} title={label} {disabled}>
      <Icon size={16} />
    </button>
  {/each}
</div>

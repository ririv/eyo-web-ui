<script lang="ts">
  import type { Snippet } from 'svelte';
  import { portal, type DragPointerType } from '@ririv/shared-kit';

  let {
    pointer,
    children,
  }: {
    pointer: { x: number; y: number; type: DragPointerType };
    children: Snippet;
  } = $props();
</script>

<!-- 预览挂在文档层，不被拖动容器裁切，也不接收事件或焦点。 -->
<div
  use:portal
  data-drag-preview
  aria-hidden="true"
  inert
  class="drag-preview pointer-events-none fixed z-[105] flex items-center gap-2 rounded-control border border-border-subtle bg-bg-tertiary/85 px-2.5 text-sm font-medium text-text-primary shadow-lg"
  style:--drag-preview-x={`${pointer.x + 12}px`}
  style:--drag-preview-y={`${pointer.y - (pointer.type === 'touch' ? 48 : 18)}px`}
>
  {@render children()}
</div>

<style>
  .drag-preview {
    --drag-preview-height: 2.25rem;
    --drag-preview-width: min(11rem, calc(100% - 16px));
    width: var(--drag-preview-width);
    height: var(--drag-preview-height);
    left: clamp(8px, var(--drag-preview-x), calc(100% - 8px - var(--drag-preview-width)));
    top: clamp(8px, var(--drag-preview-y), calc(100% - 8px - var(--drag-preview-height)));
  }
</style>

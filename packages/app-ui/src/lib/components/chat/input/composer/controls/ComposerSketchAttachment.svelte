<script lang="ts">
  import { X } from '@lucide/svelte';
  import { IconButton } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { SketchAttachment } from '../sketchDraft.svelte';

  let {
    attachment,
    supported,
    onOpen,
    onRemove,
  }: {
    attachment: SketchAttachment;
    supported: boolean;
    onOpen: () => void;
    onRemove: () => void;
  } = $props();
</script>

<div class="flex flex-wrap items-center gap-2 pt-3 pb-2" data-composer-sketch-attachment>
  <!-- 给跨在缩略图角点的按钮留出整块触摸区。 -->
  <div
    class="sketch-thumbnail group/sketch-thumbnail relative me-3 size-16 shrink-0 rounded-control"
  >
    <button
      type="button"
      class="block size-full cursor-pointer overflow-hidden rounded-[inherit] p-0 group-hover/sketch-thumbnail:ring-1 group-hover/sketch-thumbnail:ring-border-strong hover:brightness-90 focus-visible:ring-2 focus-visible:ring-border-strong"
      title={m.sketch_edit()}
      aria-label={m.sketch_edit()}
      onclick={onOpen}
    >
      <img src={attachment.url} alt="" draggable="false" class="block size-full object-cover" />
    </button>
    <IconButton
      title={m.sketch_remove()}
      size="md"
      class="remove-sketch absolute -end-2.5 -top-2.5 z-10 rounded-full! hover:bg-transparent! focus-visible:ring-2 focus-visible:ring-border-strong motion-safe:transition-opacity"
      onclick={onRemove}
    >
      <span
        class="pointer-events-none grid size-4.5 place-items-center rounded-full bg-text-primary text-bg-primary"
      >
        <X size={11} aria-hidden="true" />
      </span>
    </IconButton>
  </div>
  {#if !supported}
    <span role="status" class="text-xs text-text-secondary">{m.sketch_model_unsupported()}</span>
  {/if}
</div>

<style>
  @media (hover: hover) and (pointer: fine) and (not (any-pointer: coarse)) {
    .sketch-thumbnail :global(.remove-sketch) {
      opacity: 0;
      pointer-events: none;
    }

    .sketch-thumbnail:hover :global(.remove-sketch),
    .sketch-thumbnail :global(.remove-sketch:focus-visible) {
      opacity: 1;
      pointer-events: auto;
    }
  }
</style>

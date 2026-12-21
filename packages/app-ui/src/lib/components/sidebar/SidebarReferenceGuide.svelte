<script lang="ts">
  import { X } from '@lucide/svelte';
  import { sidebarReveal } from './sidebarReveal';
  import * as m from '$lib/paraglide/messages.js';

  let {
    visible,
    touch,
    onDismiss,
  }: {
    visible: boolean;
    touch: boolean;
    onDismiss: () => void;
  } = $props();
</script>

{#if visible}
  <div
    data-sidebar-reference-guide
    class="mx-2 mb-1 flex shrink-0 items-center gap-1 rounded-control bg-surface-hover pl-2 text-xs leading-relaxed text-text-secondary"
    transition:sidebarReveal
  >
    <p class="min-w-0 flex-1 py-1.5">
      {touch ? m.sidebar_drag_conversation_touch_guide() : m.sidebar_drag_conversation_guide()}
    </p>
    <button
      type="button"
      aria-label={m.sidebar_drag_conversation_dismiss_guide()}
      class="flex h-8 w-8 shrink-0 items-center justify-center rounded-control hover:bg-surface-hover"
      onclick={onDismiss}><X size={13} /></button
    >
  </div>
{/if}

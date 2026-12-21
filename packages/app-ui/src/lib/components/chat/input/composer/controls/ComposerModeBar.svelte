<script lang="ts">
  import { X } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { CHAT_ATTENTION_BORDER_CLASS } from '@ririv/agent-ui';

  let {
    children,
    onClose,
    closeLabel = m.common_close(),
    tone = 'accent',
  }: {
    children: Snippet;
    onClose: () => void;
    closeLabel?: string;
    tone?: 'accent' | 'attention';
  } = $props();
</script>

<div
  class="mb-1 border-b py-1 {tone === 'attention'
    ? CHAT_ATTENTION_BORDER_CLASS
    : 'border-accent/20'}"
>
  <div class="flex h-7 min-w-0 items-center gap-1.5">
    <div class="flex min-w-0 flex-1 items-center gap-1.5">
      {@render children()}
    </div>
    <button
      type="button"
      class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-surface-hover"
      title={closeLabel}
      aria-label={closeLabel}
      onclick={onClose}
    >
      <X size={13} />
    </button>
  </div>
</div>

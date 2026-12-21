<script lang="ts">
  import { Trash2, CircleAlert } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import type { DialogOptions, DialogIntent } from '$lib/stores/dialogStore.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { DialogSurface } from '@ririv/shared-kit-svelte';

  let {
    isOpen = false,
    title,
    message = '',
    content,
    confirmDisabled = false,
    confirmText,
    cancelText,
    intent = 'default',
    headingIcon: headingIconKind,
    onConfirm,
    onCancel,
  } = $props<{
    isOpen?: boolean;
    title: string;
    message?: string;
    content?: Snippet;
    confirmDisabled?: boolean;
    confirmText?: string;
    cancelText?: string;
    intent?: DialogIntent;
    headingIcon?: DialogOptions['headingIcon'];
    onConfirm: () => void;
    onCancel?: () => void;
  }>();

  let resolvedConfirmText = $derived(confirmText ?? m.common_confirm());
  let resolvedCancelText = $derived(cancelText ?? m.common_cancel());

  function handleCancel() {
    onCancel?.();
  }
</script>

<DialogSurface {isOpen} {title} closeLabel={m.common_close()} description={message} onClose={handleCancel}>
  {#snippet headingIcon()}
    {#if headingIconKind === 'warning'}
      <CircleAlert size={16} strokeWidth={2} class="shrink-0 text-danger/80" aria-hidden="true" />
    {:else if intent === 'danger'}
      <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-hover text-danger/80">
        <Trash2 size={17} strokeWidth={2.2} />
      </div>
    {/if}
  {/snippet}

      {@render content?.()}

      <div class="flex justify-end gap-2 px-[var(--dialog-padding-inline)] py-3">
        <button
          class="min-w-20 rounded-control bg-surface-hover px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-active"
          onclick={handleCancel}
          type="button"
        >
          {resolvedCancelText}
        </button>
        <button
          class="min-w-20 rounded-control px-4 py-2 text-sm font-medium transition-[background-color,transform] active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 {intent ===
          'danger'
            ? 'bg-danger/10 text-danger hover:bg-danger/15'
            : 'bg-accent text-primary-button-foreground shadow-sm hover:bg-accent-hover'}"
          onclick={onConfirm}
          disabled={confirmDisabled}
          type="button"
        >
          {resolvedConfirmText}
        </button>
      </div>
</DialogSurface>

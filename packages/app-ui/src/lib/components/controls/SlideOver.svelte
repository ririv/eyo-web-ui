<script lang="ts">
  import { X } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import { fade, fly } from 'svelte/transition';
  import { APP_ICON_CONTROL_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import { useDismissLayer } from '@ririv/shared-kit-svelte';
  import { modalFocus } from '@ririv/shared-kit';

  let { isOpen, title, subtitle, onClose, icon, footer, children } = $props<{
    isOpen: boolean;
    title: string;
    subtitle?: string;
    onClose: () => void;
    icon?: Snippet;
    footer?: Snippet;
    children: Snippet;
  }>();

  useDismissLayer(
    () => isOpen,
    () => onClose(),
  );
</script>

{#if isOpen}
  <div
    use:modalFocus={onClose}
    class="fixed inset-0 z-[100] flex items-end justify-center md:items-center md:p-6"
  >
    <button
      class="absolute inset-0 h-full w-full cursor-default border-none bg-black/40 backdrop-blur-sm"
      onclick={onClose}
      aria-label={m.common_close()}
      transition:fade={{ duration: 200 }}
      type="button"
      tabindex="-1"
    ></button>

    <div
      class="relative flex h-full w-full flex-col bg-bg-primary shadow-2xl md:h-auto md:max-h-[calc(100vh-3rem)] md:max-w-2xl md:overflow-hidden md:rounded-3xl md:border md:border-border-primary"
      transition:fly={{ y: 32, duration: 260 }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        class="flex shrink-0 items-center justify-between px-6 pt-[calc(1.5rem+env(safe-area-inset-top))] pb-4 text-left md:pt-6"
      >
        <div class="flex min-w-0 items-center gap-3">
          {#if icon}
            <div
              class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-bg-tertiary text-text-secondary"
            >
              {@render icon()}
            </div>
          {/if}
          <div class="min-w-0">
            <h2 class="truncate text-lg font-semibold text-text-primary">{title}</h2>
            {#if subtitle}
              <p class="mt-0.5 truncate text-xs text-text-tertiary">{subtitle}</p>
            {/if}
          </div>
        </div>
        <button
          class="-mr-2 {APP_ICON_CONTROL_CLASS}"
          onclick={onClose}
          type="button"
          aria-label={m.common_close()}
        >
          <X size={20} />
        </button>
      </div>

      <div class="flex-1 overflow-y-auto px-6 pb-6 text-left">
        {@render children()}
      </div>

      {#if footer}
        <div
          class="flex shrink-0 justify-end gap-3 bg-bg-primary p-6 pb-[calc(1.5rem+var(--app-safe-area-bottom))] md:pb-6"
        >
          {@render footer()}
        </div>
      {/if}
    </div>
  </div>
{/if}

<script lang="ts">
  import { Loader, RefreshCw } from '@lucide/svelte';
  import { foregroundHover } from '@ririv/shared-kit';
  import type { CatalogState } from '$lib/settings/providerModelCatalogs';
  import * as m from '$lib/paraglide/messages.js';
  import {
    APP_GROUP_HEADER_ACTION_CLASS,
    APP_INTERACTIVE_IDLE_CLASS,
    APP_INTERACTIVE_TRANSITION_CLASS,
  } from '$lib/styles/appControls';

  let {
    state,
    onRetry,
    retryControl = { type: 'text', label: m.model_selector_reload() },
    failureMessage = m.model_selector_catalog_provider_failed(),
    loadingMessage = m.model_selector_loading(),
  }: {
    state: CatalogState | undefined;
    onRetry: () => void;
    retryControl?: { type: 'text' | 'icon'; label: string };
    failureMessage?: string;
    loadingMessage?: string;
  } = $props();

  const statusId = $props.id();
  const controlBox = $derived(
    retryControl.type === 'icon'
      ? APP_GROUP_HEADER_ACTION_CLASS
      : 'inline-flex h-8 items-center gap-1.5 px-2 text-xs whitespace-nowrap',
  );
  const failed = $derived(state?.type === 'error' || state?.type === 'refreshFailed');
  const loading = $derived(!state || state.type === 'loading');
  const refreshing = $derived(state?.type === 'retrying' || state?.type === 'refreshing');
  const message = $derived.by(() => {
    if (state?.type === 'refreshFailed') return m.settings_models_catalog_refresh_failed();
    if (failed) return failureMessage;
    if (refreshing) return m.model_selector_catalog_refreshing();
    return loading ? loadingMessage : '';
  });
</script>

<div data-model-catalog-status class="flex min-w-0 items-center gap-1">
  <span id={statusId} role="status" class="sr-only">{message}</span>
  <!-- 用本地化的重试按钮尺寸占位，按钮和加载图标不改变标题行高度。 -->
  <div class="relative flex shrink-0">
    {#if failed && retryControl.type === 'icon'}
      <button
        type="button"
        class="{controlBox} touch-target focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        aria-label={retryControl.label}
        aria-describedby={statusId}
        title={retryControl.label}
        use:foregroundHover
        onclick={onRetry}
      >
        <span data-foreground-tint class={APP_INTERACTIVE_TRANSITION_CLASS}>
          <RefreshCw size={14} aria-hidden="true" />
        </span>
      </button>
    {:else if failed}
      <button
        type="button"
        class="{controlBox} rounded-full {APP_INTERACTIVE_IDLE_CLASS} {APP_INTERACTIVE_TRANSITION_CLASS} focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        aria-describedby={statusId}
        title={message}
        onclick={onRetry}
      >
        <RefreshCw size={12} aria-hidden="true" />
        {retryControl.label}
      </button>
    {:else}
      <span aria-hidden="true" class="{controlBox} invisible">
        {#if retryControl.type === 'text'}
          <span class="size-3"></span>
          {retryControl.label}
        {/if}
      </span>
      {#if loading || refreshing}
        <span
          data-catalog-loading
          aria-hidden="true"
          class="pointer-events-none absolute inset-0 flex items-center px-2 text-text-muted {retryControl.type === 'icon' ? 'justify-center' : ''}"
        >
          <Loader size={12} class="animate-spin motion-reduce:animate-none" />
        </span>
      {/if}
    {/if}
  </div>
</div>

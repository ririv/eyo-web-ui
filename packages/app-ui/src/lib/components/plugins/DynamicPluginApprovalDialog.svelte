<script lang="ts">
  import { X } from '@lucide/svelte';
  import type { DynamicPluginApprovalStore } from '$lib/plugins/dynamicPluginApproval.svelte';
  import { getLocale } from '$lib/paraglide/runtime.js';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_ICON_CONTROL_CLASS } from '$lib/styles/appControls';

  let { store }: { store: DynamicPluginApprovalStore } = $props();
  let pending = $derived(store.state.type === 'pending' ? store.state : null);
  let request = $derived(pending?.request ?? null);
  let name = $derived(request ? (getLocale() === 'zh' ? request.name.zh : request.name.en) : '');
  let purpose = $derived(
    request ? (getLocale() === 'zh' ? request.purpose.zh : request.purpose.en) : '',
  );
</script>

{#if request}
  <div
    class="fixed inset-0 z-[110] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
  >
    <section
      class="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border-border-primary bg-bg-primary shadow-2xl sm:rounded-xl sm:border"
      aria-label={m.dynamic_plugin_approval_title()}
    >
      <header class="flex items-start justify-between gap-4 px-5 pt-5 pb-3">
        <div class="min-w-0">
          <h3 class="truncate text-lg font-medium">{m.dynamic_plugin_approval_title()}</h3>
          <p class="mt-1 truncate text-sm text-text-muted">{name}</p>
        </div>
        <button
          class={APP_ICON_CONTROL_CLASS}
          type="button"
          aria-label={m.common_close()}
          onclick={() => store.decide('decline')}
        >
          <X size={18} />
        </button>
      </header>

      <div class="min-h-0 flex-1 overflow-y-auto px-5 pb-4">
        <p class="text-sm text-text-secondary">{purpose}</p>
        <p
          class="mt-3 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning"
        >
          {m.dynamic_plugin_approval_warning()}
        </p>
        <div class="mt-4 text-xs font-medium text-text-muted">
          {m.dynamic_plugin_approval_source()}
        </div>
          <div class="mt-2 text-xs text-text-muted">{m.dynamic_plugin_approval_code_client()}</div>
          <pre class="mt-2 overflow-x-auto rounded-lg bg-bg-tertiary p-3 text-xs leading-5"><code
              >{request.code.client}</code
            ></pre>
        {#if request.assets.length > 0}
          <div class="mt-4 text-xs font-medium text-text-muted">
            {m.dynamic_plugin_approval_assets()}
          </div>
          <ul class="mt-2 space-y-1 rounded-lg bg-bg-tertiary p-3 text-xs">
            {#each request.assets as asset (asset.path)}
              <li class="flex min-w-0 items-center justify-between gap-3">
                <code class="truncate">{asset.path}</code>
                <span class="shrink-0 text-text-muted">{asset.mediaType} · {asset.encoding}</span>
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <footer
        class="flex justify-end gap-2 border-t border-border-primary px-5 pt-4 pb-[calc(1rem+var(--app-safe-area-bottom))] sm:pb-4"
      >
        <button
          class="rounded-lg px-4 py-2 text-sm font-medium text-text-secondary hover:bg-bg-tertiary"
          type="button"
          onclick={() => store.decide('decline')}
        >
          {m.common_decline()}
        </button>
        <button
          class="rounded-lg bg-text-primary px-4 py-2 text-sm font-medium text-bg-primary hover:bg-text-primary/90"
          type="button"
          onclick={() => store.decide('accept')}
        >
          {m.dynamic_plugin_approval_run()}
        </button>
      </footer>
    </section>
  </div>
{/if}

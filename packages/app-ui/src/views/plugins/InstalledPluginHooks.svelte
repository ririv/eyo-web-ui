<script lang="ts">
  import { getContext } from 'svelte';
  import { hookEventLabel } from '@ririv/agent-ui';
  import type { HookEventName } from '@ririv/codex-api/generated/v2/HookEventName';
  import type { HookMetadata } from '@ririv/codex-api/generated/v2/HookMetadata';
  import type { HooksListResponse } from '@ririv/codex-api/generated/v2/HooksListResponse';
  import type { HookTrustStatus } from '@ririv/codex-api/generated/v2/HookTrustStatus';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import * as m from '$lib/paraglide/messages.js';

  let { pluginId, enabled, events }: {
    pluginId: string;
    enabled: boolean;
    events: readonly HookEventName[];
  } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  type Inventory =
    | { type: 'loading' | 'unavailable' }
    | { type: 'ready'; hooks: HookMetadata[] };
  let inventory = $state.raw<Inventory>({ type: 'loading' });
  const trustLabels = {
    managed: m.plugins_package_hook_managed,
    untrusted: m.plugins_package_hook_untrusted,
    trusted: m.plugins_package_hook_trusted,
    modified: m.plugins_package_hook_modified,
  } satisfies Record<HookTrustStatus, () => string>;

  $effect(() => {
    if (!enabled) return;
    const id = pluginId;
    let current = true;
    inventory = { type: 'loading' };
    // 插件中心没有选中的线程；这里是宿主默认工作目录的配置，不代表任意会话。
    void bridge.rpc<HooksListResponse>('hooks/list', {}).then(({ data }) => {
      if (!current) return;
      const [scope] = data;
      inventory = !scope || scope.errors.length > 0
        ? { type: 'unavailable' }
        : { type: 'ready', hooks: scope.hooks.filter((hook) => hook.source === 'plugin' && hook.pluginId === id) };
    }).catch(() => {
      if (current) inventory = { type: 'unavailable' };
    });
    return () => { current = false; };
  });
</script>

<section class="selectable-content min-w-0 space-y-2" aria-label={m.plugins_market_hooks()}>
  <h2 class="text-sm font-semibold text-text-primary">{m.plugins_market_hooks()}</h2>
  <p class="break-words text-sm text-text-secondary">
    {m.plugins_package_hook_declared({ events: events.map(hookEventLabel).join(' · ') })}
  </p>
  {#if !enabled}
    <p class="text-xs text-text-muted">{m.plugins_package_hook_plugin_disabled()}</p>
  {:else if inventory.type === 'loading'}
    <p role="status" class="text-xs text-text-muted">{m.plugins_package_hooks_loading()}</p>
  {:else if inventory.type === 'unavailable'}
    <p role="status" class="text-xs text-text-muted">{m.plugins_package_hooks_unavailable()}</p>
  {:else if inventory.type === 'ready'}
    {#if inventory.hooks.length === 0}
      <p class="text-xs text-text-muted">{m.plugins_package_hooks_not_loaded()}</p>
    {:else}
      <p class="text-xs text-text-muted">{m.plugins_package_hooks_host_config()}</p>
      <ul class="space-y-2">
        {#each inventory.hooks as hook (hook.key)}
          <li class="min-w-0 py-1">
            <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span class="text-sm font-medium text-text-primary">{hookEventLabel(hook.eventName)}</span>
              <span class="text-xs text-text-secondary">{trustLabels[hook.trustStatus]()}</span>
              {#if !hook.enabled}
                <span class="text-xs text-text-muted">{m.plugins_package_hook_disabled()}</span>
              {/if}
            </div>
            {#if hook.handlerType === 'command'}
              <code class="block whitespace-pre-wrap break-all text-xs text-text-secondary">{hook.command}</code>
            {:else if hook.handlerType === 'mcpTool'}
              <code class="block break-all text-xs text-text-secondary">{hook.server} · {hook.tool}</code>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
</section>

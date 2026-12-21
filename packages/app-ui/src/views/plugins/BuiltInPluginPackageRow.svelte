<script lang="ts">
  import { Switch } from '@ririv/shared-kit-svelte';
  import type { Snippet } from 'svelte';
  import { getPluginDisabledReason, type AppPluginListItem } from '$lib/plugins/appPluginList';
  import * as m from '$lib/paraglide/messages.js';
  import PluginListRow from './PluginListRow.svelte';
  import PluginBuiltInBadge from './PluginBuiltInBadge.svelte';
  import PluginPackageCapabilityLabels from './PluginPackageCapabilityLabels.svelte';
  import type { PluginPackageCapability } from '$lib/plugins/pluginPackageCapabilities';

  let {
    plugin,
    available,
    changingPluginId,
    onToggle,
    onOpenDetail,
    capabilities,
    openLabel,
    leading,
  }: {
    plugin: AppPluginListItem;
    available: boolean;
    changingPluginId: string | null;
    onToggle: (id: string, enabled: boolean) => void;
    onOpenDetail: (id: string) => void;
    capabilities: readonly PluginPackageCapability[];
    openLabel: string;
    leading: Snippet;
  } = $props();

  const transitioning = $derived(plugin.state.type === 'activating' || plugin.state.type === 'deactivating');
  // 串行操作锁住其它开关，但只让正在变更的那一行显示禁用样式。
  const changingAnother = $derived(changingPluginId !== null && changingPluginId !== plugin.id);
</script>

<PluginListRow
  onclick={() => onOpenDetail(plugin.id)}
  ariaLabel={openLabel}
  {leading}
>
  <div class="min-w-0">
    <div class="flex min-w-0 items-center gap-2">
      <span class="truncate text-sm font-semibold text-text-primary">{plugin.name}</span>
      <PluginBuiltInBadge />
    </div>
    <p class="mt-0.5 truncate text-xs leading-4 text-text-muted" title={plugin.description}>
      {plugin.description}
    </p>
    <PluginPackageCapabilityLabels {capabilities} />
    {#if plugin.state.type === 'failed'}
      <p class="mt-0.5 truncate text-xs leading-4 text-danger" title={plugin.state.error.message}>
        {plugin.state.error.message}
      </p>
    {/if}
  </div>

  {#snippet trailing()}
    <Switch
      controlled
      checked={plugin.activation === 'enabled'}
      disabled={!available || changingPluginId !== null || transitioning}
      disabledReason={getPluginDisabledReason(plugin.requiredBy)}
      class={changingAnother ? 'disabled:opacity-100!' : ''}
      label={m.plugins_toggle_app_plugin({ name: plugin.name })}
      onChange={(enabled: boolean) => onToggle(plugin.id, enabled)}
    />
  {/snippet}
</PluginListRow>

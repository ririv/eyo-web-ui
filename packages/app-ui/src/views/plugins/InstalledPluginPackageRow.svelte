<script lang="ts">
  import { Trash2 } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import { IconButton, Switch } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import PluginListRow from './PluginListRow.svelte';
  import PluginPackageCapabilityLabels from './PluginPackageCapabilityLabels.svelte';
  import type { PluginPackageCapability } from '$lib/plugins/pluginPackageCapabilities';
  import type { InstalledPluginPackages, InstalledPluginRow } from './installedPluginPackages.svelte';

  let { plugin, packages, onOpenDetail, capabilities, showUninstall, openLabel, leading }: {
    plugin: InstalledPluginRow;
    packages: InstalledPluginPackages;
    onOpenDetail: (id: string) => void;
    capabilities: readonly PluginPackageCapability[];
    showUninstall: boolean;
    openLabel: string;
    leading: Snippet;
  } = $props();
  const disabled = $derived(packages.operation.type !== 'idle');
</script>

<PluginListRow
  onclick={() => onOpenDetail(plugin.id)}
  ariaLabel={openLabel}
  {leading}
>
  <div class="min-w-0">
    <div class="truncate text-sm font-semibold">{plugin.name}</div>
    {#if plugin.classification.type === 'known'}
      {#if plugin.classification.manifest.description}
        <p class="mt-0.5 truncate text-xs leading-4 text-text-muted">{plugin.classification.manifest.description}</p>
      {/if}
      <PluginPackageCapabilityLabels {capabilities} />
    {:else}
      <p class="text-xs break-words text-danger">{plugin.classification.message}</p>
    {/if}
  </div>
  {#snippet trailing()}
    <Switch
      checked={plugin.enabled}
      {disabled}
      label={m.plugins_toggle_app_plugin({ name: plugin.name })}
      onChange={(enabled: boolean) => void packages.setEnabled(plugin.id, enabled)}
    />
    {#if showUninstall}<IconButton
      title={m.plugins_package_uninstall()}
      {disabled}
      onclick={() => packages.confirmUninstall(plugin)}><Trash2 size={17} /></IconButton
    >{/if}
  {/snippet}
</PluginListRow>

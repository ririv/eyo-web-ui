<script lang="ts">
  import { getPluginCapabilityLabel, type AppPluginListItem, type ConfigureAppPlugin } from '$lib/plugins/appPluginList';
  import { Badge, NEUTRAL_PILL_BADGE_CLASS } from '@ririv/shared-kit-svelte';
  import type { Snippet } from 'svelte';
  import type { PluginPackageInfo } from '$lib/plugins/pluginPackageInfo';
  import * as m from '$lib/paraglide/messages.js';
  import AppPluginConfigurationFields from './AppPluginConfigurationFields.svelte';
  import PluginPackageSettingsLayout from './PluginPackageSettingsLayout.svelte';
  import PluginDependencyLabels from './PluginDependencyLabels.svelte';
  import PluginRenderer from '@ririv/app-plugin-runtime/src/svelte/PluginRenderer.svelte';

  let { plugin, info, available, onToggle, onConfigure, onOpenInfo, showConfiguration, leading, children }: {
    plugin: AppPluginListItem;
    info: PluginPackageInfo;
    available: boolean;
    onToggle: (pluginId: string, enabled: boolean) => void;
    onConfigure: ConfigureAppPlugin;
    onOpenInfo: () => void;
    showConfiguration: boolean;
    leading: Snippet;
    children?: Snippet;
  } = $props();

  const disabled = $derived(!available || plugin.state.type === 'activating' || plugin.state.type === 'deactivating');
  const settingsProps = Object.freeze({});
</script>

{#snippet badgeRow(title: string, names: readonly string[])}
  {#if names.length > 0}
    <section aria-label={title} class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <h2 class="text-xs font-semibold text-text-primary">{title}</h2>
      <ul class="m-0 flex min-w-0 list-none flex-wrap items-center gap-1 p-0">
        {#each names as name}
          <li class="flex">
            <Badge class={NEUTRAL_PILL_BADGE_CLASS}>{name}</Badge>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
{/snippet}

<PluginPackageSettingsLayout
  {info}
  checked={plugin.activation === 'enabled'}
  disabled={disabled || Boolean(plugin.requiredBy?.length)}
  {onOpenInfo}
  {leading}
  onChange={(value) => onToggle(plugin.id, value)}
>
  {#if plugin.capabilities.length > 0 || plugin.providedServices.length > 0}
    <div class="space-y-2">
      {@render badgeRow(m.plugins_capabilities(), plugin.capabilities.map(getPluginCapabilityLabel))}
      {@render badgeRow(m.plugins_provided_services(), plugin.providedServices)}
    </div>
  {/if}
  <PluginDependencyLabels requirements={plugin.requirements} requiredBy={plugin.requiredBy} />
  {#if plugin.state.type === 'failed'}
    <p role="alert" class="selectable-content text-sm text-danger">{plugin.state.error.message}</p>
  {/if}
  {@render children?.()}
  {#if showConfiguration && plugin.configuration.length > 0}
    <AppPluginConfigurationFields {plugin} {onConfigure} {disabled} />
  {/if}
  {#if showConfiguration && plugin.settingsView}
    <PluginRenderer renderer={plugin.settingsView} renderProps={settingsProps} />
  {/if}
</PluginPackageSettingsLayout>

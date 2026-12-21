<script lang="ts">
  import { onMount } from 'svelte';
  import { Info, Package, Plug, Settings2 } from '@lucide/svelte';
  import { IconButton } from '@ririv/shared-kit-svelte';
  import type { AppPluginListItem, ConfigureAppPlugin } from '$lib/plugins/appPluginList';
  import type { PluginPackageInfo } from '$lib/plugins/pluginPackageInfo';
  import {
    builtInPackageCapabilities,
    installedPackageCapabilities,
    type PluginPackageCapability,
  } from '$lib/plugins/pluginPackageCapabilities';
  import type { PluginPackageTab } from '$lib/navigation/appRoute';
  import type { TabContentDirection } from '$lib/navigation/tabContentMotion';
  import * as m from '$lib/paraglide/messages.js';
  import PluginTabToolbar from './PluginTabToolbar.svelte';
  import PluginAddFab from './PluginAddFab.svelte';
  import PluginList from './PluginList.svelte';
  import PluginRenderer from '@ririv/app-plugin-runtime/src/svelte/PluginRenderer.svelte';
  import BuiltInPluginSettings from './BuiltInPluginSettings.svelte';
  import { useApplicationPlugins } from '$lib/plugins/applicationPluginContext';
  import { appView } from '$lib/stores/appState.svelte';
  import { getLocale } from '$lib/paraglide/runtime.js';
  import {
    createInstalledPluginPackages,
    type InstalledPluginRow,
  } from './installedPluginPackages.svelte';
  import InstalledPluginPackageRow from './InstalledPluginPackageRow.svelte';
  import InstalledPluginHooks from './InstalledPluginHooks.svelte';
  import BuiltInPluginPackageRow from './BuiltInPluginPackageRow.svelte';
  import AgentPluginReviewSheet from './AgentPluginReviewSheet.svelte';
  import PluginPackageContentsOverview from './PluginPackageContentsOverview.svelte';
  import InstalledPluginBackgroundSetting from './InstalledPluginBackgroundSetting.svelte';
  import PluginPackageSettingsLayout from './PluginPackageSettingsLayout.svelte';
  import PluginPackageInfoPage from './PluginPackageInfoPage.svelte';

  let {
    plugins,
    showBuiltIn,
    available,
    onToggle,
    onConfigure,
    tab = 'apps',
    detail,
    listDirection,
    onDetailTitle,
  }: {
    plugins: AppPluginListItem[];
    showBuiltIn: boolean;
    available: boolean;
    onToggle: (pluginId: string, enabled: boolean) => void;
    onConfigure: ConfigureAppPlugin;
    tab?: PluginPackageTab;
    detail: typeof appView.pluginPackageDetail;
    listDirection?: TabContentDirection;
    onDetailTitle: (title: string) => void;
  } = $props();

  const manager = useApplicationPlugins();
  const extensionsOnly = $derived(tab === 'extensions');
  // 内置扩展图标是彩色 logo，与 MCP/Skill logo 一致用 32px；兜底线条图标沿用 20/24px。
  const pluginLogoProps = Object.freeze({ size: 32 });
  const lineIconSize = { row: 20, header: 24 } as const;
  const installed = createInstalledPluginPackages();
  const installedCatalog = $derived(installed.catalog);
  let revision = $state(0);
  onMount(() => manager.subscribe(() => revision++));
  const managerState = $derived.by(() => {
    void revision;
    return manager.getState();
  });
  const changingPluginId = $derived(
    managerState.type === 'ready' && managerState.operation.type === 'changing'
      ? managerState.operation.pluginId
      : null,
  );
  let searchQueries = $state<Record<PluginPackageTab, string>>({ apps: '', extensions: '' });
  const searchQuery = $derived(searchQueries[tab]);
  const normalizedSearchQuery = $derived(searchQuery.trim().toLocaleLowerCase(getLocale()));
  const compare = $derived(new Intl.Collator(getLocale(), { numeric: true }).compare);
  type PackageRow = (
    | { type: 'builtIn'; plugin: AppPluginListItem }
    | { type: 'installed'; plugin: InstalledPluginRow }
  ) & { capabilities: readonly PluginPackageCapability[] };
  function packageInfo(entry: PackageRow): PluginPackageInfo {
    if (entry.type === 'builtIn') {
      const { name, version, description, author } = entry.plugin;
      return { source: 'builtIn', name, version, description, author };
    }
    const { name, classification } = entry.plugin;
    if (classification.type === 'error') return { source: 'installed', name };
    const { version, description, author, license } = classification.manifest;
    return {
      source: 'installed', name,
      version: version ?? undefined, description: description ?? undefined,
      author: author?.name, license: license ?? undefined,
    };
  }
  const catalog = $derived.by(() => {
    const rows: PackageRow[] = [];
    if (showBuiltIn) {
      for (const plugin of plugins) {
        rows.push({ type: 'builtIn', plugin, capabilities: builtInPackageCapabilities(plugin.capabilities) });
      }
    }
    if (installedCatalog.type === 'ready') {
      for (const plugin of installedCatalog.entries) {
        const capabilities = plugin.classification.type === 'known'
          ? installedPackageCapabilities(plugin.classification.features)
          : [];
        rows.push({ type: 'installed', plugin, capabilities });
      }
    }
    return rows.sort((a, b) => compare(a.plugin.name, b.plugin.name));
  });
  const visiblePlugins = $derived(extensionsOnly
    ? catalog.filter((entry) => entry.capabilities.includes('extension'))
    : catalog);
  const filteredPlugins = $derived(visiblePlugins.filter((entry) => {
    const description = entry.type === 'builtIn'
      ? entry.plugin.description
      : entry.plugin.classification.type === 'known'
        ? entry.plugin.classification.manifest.description
        : undefined;
    const text = description ? [entry.plugin.name, description] : [entry.plugin.name];
    return text.some((field) => field.toLocaleLowerCase(getLocale()).includes(normalizedSearchQuery));
  }));
  const loading = $derived(
    installedCatalog.type === 'loading' ||
    (showBuiltIn && managerState.type === 'loading'),
  );
  const hasError = $derived(
    installedCatalog.type === 'failed' || (showBuiltIn && managerState.type === 'failed'),
  );
  const selectedPlugin = $derived.by(() => {
    if (!detail) return null;
    const entry = visiblePlugins.find((row) => row.type === detail.source && row.plugin.id === detail.id);
    return entry ? { ...entry, info: packageInfo(entry) } : null;
  });
  $effect(() => {
    if (selectedPlugin) onDetailTitle(selectedPlugin.info.name);
  });
  const openInfo = () => appView.openPluginPackageInfo();
  function openExtension(entry: PackageRow) {
    appView.openPluginPackage(entry.plugin.id, entry.type, 'extensions');
  }

</script>

{#snippet globalSettings()}
  <IconButton size="xl" title={m.plugins_extensions_global_settings()} onclick={() => appView.openAppExtensionSettings()}>
    <Settings2 size={16} />
  </IconButton>
{/snippet}

{#snippet pluginIcon(entry: PackageRow, placement: keyof typeof lineIconSize)}
  {#if !extensionsOnly}
    <Package size={lineIconSize[placement]} aria-hidden="true" />
  {:else if entry.type === 'builtIn'}
    {@const icon = entry.plugin.icon}
    <PluginRenderer renderer={icon} renderProps={pluginLogoProps} tag="span" className="flex shrink-0" />
  {:else}
    <Plug size={lineIconSize[placement]} aria-hidden="true" />
  {/if}
{/snippet}

{#if selectedPlugin && detail?.page === 'info'}
  <PluginPackageInfoPage info={selectedPlugin.info} />
{:else if selectedPlugin?.type === 'builtIn'}
  <BuiltInPluginSettings
    plugin={selectedPlugin.plugin}
    info={selectedPlugin.info}
    {available}
    {onToggle}
    {onConfigure}
    onOpenInfo={openInfo}
    showConfiguration={extensionsOnly || !selectedPlugin.capabilities.includes('extension')}
  >
    {#snippet leading()}{@render pluginIcon(selectedPlugin, 'header')}{/snippet}
    {#if !extensionsOnly && selectedPlugin.capabilities.length > 0}
      <PluginPackageContentsOverview
        appExtensions={[selectedPlugin.info.name]}
        onOpenExtension={() => openExtension(selectedPlugin)}
      />
    {/if}
  </BuiltInPluginSettings>
{:else if selectedPlugin?.type === 'installed'}
  {@const plugin = selectedPlugin.plugin}
  {@const classification = plugin.classification}
  <PluginPackageSettingsLayout
    info={selectedPlugin.info}
    checked={plugin.enabled}
    disabled={installed.operation.type !== 'idle'}
    onOpenInfo={openInfo}
    onChange={(enabled) => void installed.setEnabled(plugin.id, enabled)}
  >
    {#snippet leading()}{@render pluginIcon(selectedPlugin, 'header')}{/snippet}
    {#if classification.type === 'error'}
      <p role="alert" class="selectable-content text-sm text-danger">{classification.message}</p>
    {:else if extensionsOnly && classification.features.hasBackground}
      <InstalledPluginBackgroundSetting {plugin} packages={installed} />
    {:else if !extensionsOnly}
      <PluginPackageContentsOverview
        skills={classification.contents.skills}
        unreadableSkills={classification.contents.unreadableSkills}
        mcpServers={classification.contents.mcpServers}
        appExtensions={classification.contents.appExtensions.map((extension) => {
          switch (extension) {
            case 'backgroundImage': return m.plugins_package_extension_background();
          }
        })}
        onOpenExtension={() => openExtension(selectedPlugin)}
      />
      {#if classification.contents.hookEvents.length > 0}
        {#key plugin.id}
          <InstalledPluginHooks pluginId={plugin.id} enabled={plugin.enabled} events={classification.contents.hookEvents} />
        {/key}
      {/if}
    {/if}
    {#if installed.failure}
      <p role="alert" class="selectable-content text-sm text-danger">{installed.failure}</p>
    {/if}
  </PluginPackageSettingsLayout>
{:else if detail}
  {#if detail.source === 'installed' && installedCatalog.type === 'failed'}
    <p role="alert" class="selectable-content text-sm text-danger">{installedCatalog.message}</p>
  {:else if detail.source === 'builtIn' && managerState.type === 'failed'}
    <p role="alert" class="selectable-content text-sm text-danger">{managerState.error.message}</p>
  {:else if detail.source === 'installed' ? installedCatalog.type === 'loading' : managerState.type === 'loading'}
    <p role="status" class="text-sm text-text-muted">{m.plugins_package_loading()}</p>
  {:else}
    <p role="alert" class="text-sm text-text-muted">{m.plugins_package_not_found()}</p>
  {/if}
{:else}
  <div class="space-y-4">
    {#if extensionsOnly}
      <div class="flex items-start gap-2 px-1">
        <Info size={16} class="mt-0.5 shrink-0 text-text-muted" aria-hidden="true" />
        <p class="selectable-content text-sm leading-5 text-text-secondary">{m.plugins_extensions_notice()}</p>
      </div>
    {/if}
    <PluginTabToolbar
      bind:value={searchQueries[tab]}
      placeholder={extensionsOnly ? m.plugins_extensions_search() : m.plugins_search_app_plugins()}
      actions={extensionsOnly && showBuiltIn ? globalSettings : undefined}
    />
    <PluginList label={extensionsOnly ? m.plugins_package_app_extension() : m.plugins_tabs_apps()} direction={listDirection}>
      {#if showBuiltIn && managerState.type === 'failed'}
        <p role="alert" class="selectable-content px-3 py-4 text-sm text-danger">
          {managerState.error.message}
        </p>
      {/if}
      {#if installedCatalog.type === 'failed'}
        <p role="alert" class="selectable-content px-3 py-4 text-sm text-danger">
          {installedCatalog.message}
        </p>
      {/if}
      {#if filteredPlugins.length === 0 && !hasError}
        <div class="px-3 py-8 text-center text-sm text-text-muted">
          {loading
            ? m.plugins_package_loading()
            : normalizedSearchQuery
              ? m.plugins_no_matching_app_plugins()
              : extensionsOnly
                ? m.plugins_extensions_empty()
                : m.plugins_no_app_plugins()}
        </div>
      {/if}
      {#each filteredPlugins as entry (JSON.stringify([entry.type, entry.plugin.id]))}
        {@const capabilities = extensionsOnly ? [] : entry.capabilities}
        {#if entry.type === 'installed'}
          <InstalledPluginPackageRow
            plugin={entry.plugin}
            packages={installed}
            {capabilities}
            showUninstall={!extensionsOnly}
            openLabel={extensionsOnly ? m.plugins_open_package_settings({ name: entry.plugin.name }) : m.plugins_open_package_overview({ name: entry.plugin.name })}
            onOpenDetail={(id) => appView.openPluginPackage(id, 'installed', tab)}
          >
            {#snippet leading()}{@render pluginIcon(entry, 'row')}{/snippet}
          </InstalledPluginPackageRow>
        {:else}
          <BuiltInPluginPackageRow
            plugin={entry.plugin}
            {available}
            {changingPluginId}
            {onToggle}
            {capabilities}
            openLabel={extensionsOnly ? m.plugins_open_package_settings({ name: entry.plugin.name }) : m.plugins_open_package_overview({ name: entry.plugin.name })}
            onOpenDetail={(id) => appView.openPluginPackage(id, 'builtIn', tab)}
          >
            {#snippet leading()}{@render pluginIcon(entry, 'row')}{/snippet}
          </BuiltInPluginPackageRow>
        {/if}
      {/each}
    </PluginList>
    {#if installed.failure && !('candidate' in installed.operation)}
      <p role="alert" class="selectable-content text-xs break-words text-danger">{installed.failure}</p>
    {/if}
    {#if !extensionsOnly}
      <PluginAddFab
        disabled={installed.operation.type !== 'idle'}
        onAdd={() => void installed.chooseDirectory()}
      />
    {/if}
  </div>
{/if}

<AgentPluginReviewSheet packages={installed} />

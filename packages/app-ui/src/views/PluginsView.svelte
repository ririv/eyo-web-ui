<script lang="ts">
  import { getContext, untrack } from 'svelte';
  import { AppTabs, type AppTabOption } from '@ririv/shared-kit-svelte';
  import type { LayoutMode } from '$lib/viewport/layoutMode';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { appView, type PluginTab } from '../lib/stores/appState.svelte';
  import type { AppPluginListItem, ConfigureAppPlugin } from '../lib/plugins/appPluginList';
  import PageStack from '../lib/navigation/PageStack.svelte';
  import TabContentTransition from '../lib/navigation/TabContentTransition.svelte';
  import type { TabContentDirection } from '../lib/navigation/tabContentMotion';
  import NavigationPageSurface from '../lib/components/ui/NavigationPageSurface.svelte';
  import PageHeader from '../lib/components/ui/PageHeader.svelte';
  import PageBreadcrumbs from '../lib/components/ui/PageBreadcrumbs.svelte';
  import { formatAppRoute, pluginMarketplaceRoute, pluginPackageSettingsRoute } from '../lib/navigation/appRoute';
  import { mcpPluginDetailKey, parseMcpPluginPage } from '../lib/navigation/mcpPluginPage';
  import SkillsTab from './plugins/SkillsTab.svelte';
  import McpServersTab from './plugins/McpServersTab.svelte';
  import { mcpRegistryBrowserFor } from '../lib/plugins/mcpRegistryBrowser.svelte';
  import AppPluginsTab from './plugins/AppPluginsTab.svelte';
  import PluginMarketplacePage from './plugins/PluginMarketplacePage.svelte';
  import PluginDiscoverPage from './plugins/PluginDiscoverPage.svelte';
  import PluginMarketplaceDetail from './plugins/PluginMarketplaceDetail.svelte';
  import AppExtensionSettings from './plugins/AppExtensionSettings.svelte';
  import PluginPageScroll from './plugins/PluginPageScroll.svelte';
  import { skillsCatalogFor } from '$lib/plugins/skillsCatalog.svelte';
  import * as m from '../lib/paraglide/messages.js';
  import type { VisualLayerOrderGroup, VisualLayerSlot } from '../lib/plugins/visualLayerOrder';
  import type { UiListSlotEntryReference } from '@ririv/app-plugin-runtime';
  const contentWidth = '3xl';

  let {
    layout,
    appPlugins,
    appPluginsAvailable,
    onToggleAppPlugin,
    onConfigureAppPlugin,
    visualLayerOrderGroups,
    onMoveVisualLayer,
  } = $props<{
    layout: LayoutMode;
    appPlugins: AppPluginListItem[];
    appPluginsAvailable: boolean;
    onToggleAppPlugin: (pluginId: string, enabled: boolean) => void;
    onConfigureAppPlugin: ConfigureAppPlugin;
    visualLayerOrderGroups: VisualLayerOrderGroup[];
    onMoveVisualLayer: (
      name: VisualLayerSlot,
      entry: UiListSlotEntryReference,
      toIndex: number,
    ) => void;
  }>();
  const splitLayout = $derived(layout === 'split');
  const navigateUp = () => appView.navigateUp();

  const skills = skillsCatalogFor(getContext<BridgeClient>(BRIDGE_CONTEXT_KEY));
  const registry = mcpRegistryBrowserFor(getContext<BridgeClient>(BRIDGE_CONTEXT_KEY));
  let skillsSearchQuery = $state('');
  let marketplaceSearchQuery = $state('');
  let discoverSearchQuery = $state('');
  let marketplaceRevision = $state(0);
  let marketplaceTitle = $state<{ key: string; label: string } | null>(null);
  const marketplaceRootKey = formatAppRoute(pluginMarketplaceRoute());
  const activeTab = $derived(appView.activePluginTab);
  const detail = $derived(appView.pluginDetail);
  const packageDetail = $derived(appView.pluginPackageDetail);
  const extensionSettings = $derived(appView.appExtensionSettingsOpen);
  const marketplace = $derived(appView.pluginMarketplacePage);
  const inDetail = $derived(detail !== null);
  const mcpPage = $derived(mcpPageFor(activeTab, detail));
  const detailKey = $derived(
    marketplace?.type === 'detail'
      ? formatAppRoute({ ...pluginMarketplaceRoute(), page: 'marketplacePlugin', reference: marketplace.reference })
      : marketplace?.type === 'list' ? marketplaceRootKey
      : inDetail ? JSON.stringify([activeTab, detail, packageDetail, extensionSettings]) : 'list',
  );
  const packageInfoOpen = $derived(packageDetail?.page === 'info');
  const currentPage = $derived({
    key: detailKey,
    branch: activeTab,
    depth: !inDetail ? 0 : packageInfoOpen || marketplace?.type === 'detail' || mcpPage.type === 'edit' || mcpPage.type === 'registry-server' ? 2 : 1,
    tab: activeTab,
    detail,
    packageDetail,
    extensionSettings,
    marketplace,
    mcpPage,
  });
  const backPage = $derived.by((): typeof currentPage | undefined => {
    const parent = appView.parentRoute;
    if (parent?.type !== 'plugins') return;
    const parentPackage = parent.detail !== null && packageDetail?.page === 'info'
      ? { ...packageDetail, page: 'settings' as const }
      : null;
    const parentMarket = parent.detail !== null && parent.page === 'marketplace';
    return {
      key: parentMarket ? marketplaceRootKey
        : parent.detail === null ? 'list' : JSON.stringify([parent.tab, parent.detail, parentPackage, false]),
      branch: parent.tab,
      depth: parent.detail === null ? 0 : 1,
      tab: parent.tab,
      detail: parent.detail,
      packageDetail: parentPackage,
      extensionSettings: false,
      marketplace: parentMarket ? { type: 'list' } : null,
      mcpPage: mcpPageFor(parent.tab, parent.detail),
    };
  });

  let packageTitle = $state<{ key: string; label: string } | null>(null);
  const packageTitleKey = $derived(
    packageDetail ? JSON.stringify([packageDetail.source, packageDetail.id]) : null,
  );
  const packageLabel = $derived(
    packageTitle && packageTitle.key === packageTitleKey ? packageTitle.label : null,
  );

  $effect(() => {
    if (activeTab !== 'skills') return;
    const generation = skills.generation;
    untrack(() => void skills.ensureLoaded(generation));
  });
  const selectedSkill = $derived(
    activeTab === 'skills' && detail !== null && skills.state.type === 'ready'
      ? skills.state.skills.find((skill) => skill.path === detail)
      : undefined,
  );
  $effect(() => {
    if (
      activeTab === 'skills' &&
      detail !== null &&
      skills.hasCurrentSnapshot &&
      !selectedSkill
    ) {
      appView.closePluginDetail(true);
    }
  });

  const detailTitle = $derived.by(() => {
    if (activeTab === 'skills') return selectedSkill?.displayName;
    if (activeTab === 'mcp' || (activeTab === 'discover' && mcpPage.type !== 'invalid')) {
      switch (mcpPage.type) {
        case 'new':
          return m.plugins_add_mcp_server();
        case 'edit':
          return m.plugins_edit_mcp_server();
        case 'server':
          return mcpPage.name;
        case 'registry':
          return m.plugins_mcp_registry_title();
        case 'registry-server':
          return registry.server(mcpPage)?.title;
        case 'list':
        case 'invalid':
          return undefined;
      }
    }
    if (extensionSettings) return m.plugins_extensions_global_settings();
    if (marketplace?.type === 'list') return m.plugins_market_title();
    if (marketplace?.type === 'detail') {
      return marketplaceTitle?.key === detailKey ? marketplaceTitle.label : m.plugins_market_package();
    }
    if (packageInfoOpen) return m.plugins_package_info();
    return packageLabel;
  });
  const breadcrumbs = $derived.by(() => {
    const items: { key: string; label: string; href?: string }[] = [
      {
        key: 'root',
        label: m.sidebar_plugins(),
        href: inDetail
          ? formatAppRoute({ type: 'plugins', tab: activeTab, detail: null })
          : undefined,
      },
    ];
    if (packageDetail?.page === 'info' && packageLabel) {
      const href = formatAppRoute(
        pluginPackageSettingsRoute(packageDetail.id, packageDetail.source, packageDetail.tab),
      );
      items.push({
        key: `package:${packageTitleKey}`,
        label: packageLabel,
        href,
      });
    } else if (marketplace?.type === 'detail') {
      items.push({
        key: marketplaceRootKey,
        label: m.plugins_market_title(),
        href: marketplaceRootKey,
      });
    } else if (mcpPage.type === 'registry-server') {
      items.push({
        key: 'mcp:registry',
        label: m.plugins_mcp_registry_title(),
        href: formatAppRoute({ type: 'plugins', tab: 'discover', detail: mcpPluginDetailKey({ type: 'registry' }) }),
      });
    } else if (mcpPage.type === 'edit') {
      items.push({
        key: `mcp:${mcpPage.name}`,
        label: mcpPage.name,
        href: formatAppRoute({
          type: 'plugins',
          tab: 'mcp',
          detail: mcpPluginDetailKey({ type: 'server', name: mcpPage.name }),
        }),
      });
    }
    if (inDetail && detailTitle) {
      const key =
        packageDetail?.page === 'settings'
          ? `package:${packageTitleKey}`
          : mcpPage.type === 'server'
            ? `mcp:${mcpPage.name}`
            : mcpPage.type === 'registry'
              ? 'mcp:registry'
            : detailKey;
      items.push({ key, label: detailTitle });
    }
    return items;
  });

  type TabOption = AppTabOption<PluginTab>;

  let tabOptions = $derived<TabOption[]>([
    { value: 'discover', label: m.plugins_tabs_discover() },
    { value: 'apps', label: m.plugins_tabs_apps(), separatorBefore: true },
    { value: 'skills', label: m.plugins_tabs_skills() },
    { value: 'mcp', label: m.plugins_tabs_mcp() },
    { value: 'extensions', label: m.plugins_package_app_extension() },
  ]);
  const tabOrder = $derived(tabOptions.map(({ value }) => value));

  function setTab(id: PluginTab) {
    appView.switchToPlugins(id);
  }

  /** 发现页只承载 MCP 市场页面，其余 MCP 页面都在 MCP 标签下。 */
  function mcpPageFor(tab: PluginTab, value: string | null) {
    const page = parseMcpPluginPage(tab === 'mcp' || tab === 'discover' ? value : null);
    if (tab !== 'discover' || page.type === 'list' || page.type === 'registry' || page.type === 'registry-server') return page;
    return { type: 'invalid' } as const;
  }

  function stackedTitle(page: typeof currentPage) {
    if (page.key === detailKey) return detailTitle ?? m.sidebar_plugins();
    if (page.marketplace?.type === 'list') return m.plugins_market_title();
    if (page.marketplace?.type === 'detail') {
      return marketplaceTitle?.key === page.key ? marketplaceTitle.label : m.plugins_market_package();
    }
    if (page.mcpPage.type === 'server') return page.mcpPage.name;
    if (page.mcpPage.type === 'registry') return m.plugins_mcp_registry_title();
    if (page.packageDetail) return packageLabel ?? m.sidebar_plugins();
    return m.sidebar_plugins();
  }
</script>

<NavigationPageSurface class="flex-col overflow-hidden">
  {#if splitLayout}
    <PageHeader {layout} topEdge="screen" splitWidth={contentWidth}>
      {#snippet content()}
        <PageBreadcrumbs label={m.plugins_breadcrumb_label()} items={breadcrumbs} />
      {/snippet}
    </PageHeader>
  {/if}

  <PageStack page={currentPage} {backPage} {layout} animation={appView.navigationAnimation}>
    {#snippet children(page)}
        {#if !splitLayout}
          <PageHeader {layout} topEdge="screen" splitWidth={contentWidth} onBack={navigateUp}>
            {#snippet content()}
              <span class="font-medium text-text-primary">{stackedTitle(page)}</span>
            {/snippet}
          </PageHeader>
        {/if}
        {#if page.marketplace?.type === 'detail' || page.mcpPage.type === 'registry-server'}
          {@render tabContent(page.tab, page, 'none')}
        {:else}
        <PluginPageScroll label={m.sidebar_plugins()} width={contentWidth}>
          {#if page.detail === null}
            <AppTabs
              tabClass="gap-1.5 rounded-list-row px-2.5 py-1.5 text-sm font-semibold leading-5"
              indicatorClass="rounded-list-row"
              ariaLabel={m.sidebar_plugins()}
              class="scrollbar-hide mb-4"
              value={page.tab}
              options={tabOptions}
              onChange={setTab}
            />
            <TabContentTransition value={page.tab} order={tabOrder}>
              {#snippet children(tab, direction)}
                {@render tabContent(tab, page, direction)}
              {/snippet}
            </TabContentTransition>
          {:else}
            {@render tabContent(page.tab, page, 'none')}
          {/if}
        </PluginPageScroll>
        {/if}
    {/snippet}
  </PageStack>
</NavigationPageSurface>

{#snippet tabContent(tab: PluginTab, page: typeof currentPage, listDirection: TabContentDirection)}
  {#if tab === 'discover' && page.detail === null}
    <PluginDiscoverPage bind:query={discoverSearchQuery} revision={marketplaceRevision} {listDirection} />
  {:else if tab === 'skills'}
    <SkillsTab path={page.detail} catalog={skills} bind:searchQuery={skillsSearchQuery} {listDirection} />
  {:else if tab === 'mcp' || (tab === 'discover' && page.mcpPage.type !== 'list' && page.mcpPage.type !== 'invalid')}
    <McpServersTab page={page.mcpPage} {listDirection} registryPageWidth={contentWidth} />
  {:else if page.extensionSettings}
    <AppExtensionSettings groups={visualLayerOrderGroups} onMove={onMoveVisualLayer} />
  {:else if page.marketplace?.type === 'list'}
    <PluginMarketplacePage bind:query={marketplaceSearchQuery} revision={marketplaceRevision} />
  {:else if page.marketplace?.type === 'detail'}
    <PluginMarketplaceDetail
      reference={page.marketplace.reference}
      width={contentWidth}
      onTitle={(label) => {
        if (page.key === detailKey) marketplaceTitle = { key: page.key, label };
      }}
      onChange={() => { marketplaceRevision++; }}
    />
  {:else if tab === 'discover'}
    <p role="alert" class="text-sm text-text-muted">{m.plugins_mcp_details_not_found()}</p>
  {:else}
    <AppPluginsTab
      {tab}
      {listDirection}
      detail={page.packageDetail}
      onDetailTitle={(label) => {
        if (page.key === detailKey && packageTitleKey)
          packageTitle = { key: packageTitleKey, label };
      }}
      plugins={appPlugins}
      showBuiltIn
      available={appPluginsAvailable}
      onToggle={onToggleAppPlugin}
      onConfigure={onConfigureAppPlugin}
    />
  {/if}
{/snippet}

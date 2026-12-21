import {
  BuildFeature,
  isFeatureEnabled,
  type EnabledFeatures,
} from '../developmentFeatures';
import { findModelProvider, isModelProviderConfigurable } from '../settings/providers';
import { isBuiltInAppPluginAvailable, type AppPluginHostCapabilities } from '../plugins/appPluginAvailability';
import type { MarketplacePluginRef } from '../plugins/pluginMarketplace';
import type { AgentViewportPanel } from '../viewport/agentViewport.svelte';

/** 可进入详情的插件标签（包含 MCP 新建/编辑页）。 */
export type PluginDetailTab = 'discover' | 'skills' | 'mcp' | 'apps';
export type PluginTab = PluginDetailTab | 'extensions';
export type PluginPackageTab = 'apps' | 'extensions';
export type PluginPackageSource = 'builtIn' | 'installed';
export type PluginMarketplaceRoute =
  | { type: 'plugins'; tab: 'discover'; detail: 'market'; page: 'marketplace'; source?: never }
  | {
      type: 'plugins'; tab: 'discover'; detail: 'market'; page: 'marketplacePlugin';
      reference: MarketplacePluginRef; source?: never;
    };
export type SettingsPageId =
  | 'models'
  | 'appearance'
  | 'companion'
  | 'behavior'
  | 'general'
  | 'execution'
  | 'device-use'
  | 'system-permissions'
  | 'wayland'
  | 'archived'
  | 'about';

export type AppRoute =
  | { type: 'chat' }
  | { type: 'conversation'; threadId: string }
  | { type: 'agentViewport'; threadId: string; panel: AgentViewportPanel }
  | { type: 'plugins'; tab: PluginTab; detail: null }
  /** 详情项的标识（如 Skill 路径、MCP 页面或发现页里的 MCP 市场页面）。 */
  | { type: 'plugins'; tab: 'discover' | 'skills' | 'mcp'; detail: string; source?: never; page?: never }
  | { type: 'plugins'; tab: PluginPackageTab; detail: string; source?: 'installed'; page?: 'info' }
  | { type: 'plugins'; tab: 'extensions'; detail: 'global'; page: 'extensionSettings'; source?: never }
  | PluginMarketplaceRoute
  | { type: 'settings'; page: 'model-provider'; providerId: string }
  /** 执行环境下的 SSH 连接编辑页；profileId 为 null 表示新建。 */
  | { type: 'settings'; page: 'ssh-connection'; profileId: string | null }
  | { type: 'settings'; page: 'phone-control-history' }
  | { type: 'settings'; page: 'third-party-licenses' }
  | { type: 'settings'; page: SettingsPageId | null };

const PLUGIN_TABS = new Set<string>(['discover', 'skills', 'mcp', 'apps', 'extensions'] satisfies PluginTab[]);
const SETTINGS_PAGES = new Set<SettingsPageId>([
  'models',
  'appearance',
  'companion',
  'behavior',
  'general',
  'execution',
  'device-use',
  'system-permissions',
  'wayland',
  'archived',
  'about',
]);

export function pluginPackageSettingsRoute(
  id: string,
  source: PluginPackageSource,
  tab: PluginPackageTab = 'apps',
): AppRoute {
  return { type: 'plugins', tab, detail: id, ...(source === 'installed' ? { source } : {}) };
}

export function pluginMarketplaceRoute(): Extract<PluginMarketplaceRoute, { page: 'marketplace' }> {
  return { type: 'plugins', tab: 'discover', detail: 'market', page: 'marketplace' };
}

/** Hidden settings cannot be opened through a bookmark or navigation history. */
export function visibleAppRoute(
  route: AppRoute,
  features?: EnabledFeatures,
  pluginHost: AppPluginHostCapabilities = { localDictionary: false },
): AppRoute {
  if (
    route.type === 'plugins' && route.detail !== null &&
    (route.page === 'marketplace' || route.page === 'marketplacePlugin') &&
    !isFeatureEnabled(BuildFeature.PluginMarketplace, features)
  ) {
    return { type: 'plugins', tab: 'apps', detail: null };
  }
  if (
    route.type === 'plugins' &&
    (route.tab === 'apps' || route.tab === 'extensions') &&
    route.detail !== null &&
    route.source !== 'installed' &&
    !(route.page === 'extensionSettings'
      ? isFeatureEnabled(BuildFeature.ApplicationPlugins, features)
      : isBuiltInAppPluginAvailable(route.detail, pluginHost, features))
  ) {
    return { type: 'plugins', tab: route.tab, detail: null };
  }
  if (route.type !== 'settings') return route;
  if (route.page === 'model-provider') {
    const provider = findModelProvider(route.providerId);
    if (provider && !isModelProviderConfigurable(provider, features)) {
      return { type: 'settings', page: 'models' };
    }
  }
  return route;
}

export function parseAppRoute(hash: string): AppRoute {
  if (hash === '' || hash === '#' || hash === '#/' || hash === '#/chat') {
    return { type: 'chat' };
  }

  const segments = hash.replace(/^#\//, '').split('/');
  switch (segments[0]) {
    case 'chat': {
      const threadId = decodeURIComponent(segments[1] ?? '');
      if (segments.length !== 2 || !threadId) throw new Error(`无效会话路由：${hash}`);
      return { type: 'conversation', threadId };
    }
    case 'agent-viewport': {
      const threadId = decodeURIComponent(segments[1] ?? '');
      const panel = segments[2];
      if (
        segments.length !== 3 ||
        !threadId ||
        !['icon', 'composer', 'currentTurn'].includes(panel ?? '')
      ) {
        throw new Error(`无效副屏路由：${hash}`);
      }
      return { type: 'agentViewport', threadId, panel: panel as AgentViewportPanel };
    }
    case 'plugins': {
      const tab = segments[1] ?? 'discover';
      if (tab === 'discover' && segments[2] === 'market') {
        const market = pluginMarketplaceRoute();
        if (segments.length === 3) return market;
        const [, , , kind, source, plugin] = segments;
        if (segments.length !== 6 || !source || !plugin || (kind !== 'local' && kind !== 'remote')) {
          throw new Error(`无效插件市场详情路由：${hash}`);
        }
        const location = decodeURIComponent(source);
        return {
          ...market,
          page: 'marketplacePlugin',
          reference: {
            marketplace: kind === 'local' ? { type: 'local', path: location } : { type: 'remote', name: location },
            name: decodeURIComponent(plugin),
          },
        };
      }
      if (tab === 'extensions' && segments.length === 4 && segments[2] === 'settings' && segments[3] === 'general') {
        return { type: 'plugins', tab, detail: 'global', page: 'extensionSettings' };
      }
      if (tab === 'apps' || tab === 'extensions') {
        const installed = segments[2] === 'installed' && segments.length > 3;
        const encodedId = segments[installed ? 3 : 2];
        const settingsLength = installed ? 4 : 3;
        if (encodedId && segments.length === settingsLength + 1 && segments[settingsLength] === 'info') {
          return {
            type: 'plugins', tab, detail: decodeURIComponent(encodedId), page: 'info',
            ...(installed ? { source: 'installed' } : {}),
          };
        }
        if (installed && encodedId && segments.length === settingsLength) {
          return { type: 'plugins', tab, detail: decodeURIComponent(encodedId), source: 'installed' };
        }
      }
      if (segments.length > 3) throw new Error(`无效插件路由：${hash}`);
      if (!PLUGIN_TABS.has(tab as PluginTab)) {
        throw new Error(`未知插件页路由：${hash}`);
      }
      const encodedDetail = segments[2];
      if (encodedDetail === undefined) {
        return { type: 'plugins', tab: tab as PluginTab, detail: null };
      }
      if (encodedDetail === '') {
        throw new Error(`无效插件详情路由：${hash}`);
      }
      return {
        type: 'plugins',
        tab: tab as PluginPackageTab | 'discover' | 'skills' | 'mcp',
        detail: decodeURIComponent(encodedDetail),
      };
    }
    case 'settings': {
      const page = segments[1];
      if (page === undefined) return { type: 'settings', page: null };
      if (page === 'about' && segments[2] === 'licenses') {
        if (segments.length !== 3) throw new Error(`无效第三方许可路由：${hash}`);
        return { type: 'settings', page: 'third-party-licenses' };
      }
      if (page === 'device-use' && segments[2] === 'phone-control-history') {
        if (segments.length !== 3) throw new Error(`无效手机操控记录路由：${hash}`);
        return { type: 'settings', page: 'phone-control-history' };
      }
      if (page === 'model-provider') {
        const providerId = segments[2];
        if (segments.length !== 3 || !providerId || !findModelProvider(providerId)) {
          throw new Error(`无效模型提供商路由：${hash}`);
        }
        return { type: 'settings', page: 'model-provider', providerId };
      }
      if (page === 'execution' && segments[2] === 'ssh') {
        if (segments.length > 4 || segments[3] === '') {
          throw new Error(`无效 SSH 连接路由：${hash}`);
        }
        const encodedProfileId = segments[3];
        return {
          type: 'settings',
          page: 'ssh-connection',
          profileId: encodedProfileId === undefined ? null : decodeURIComponent(encodedProfileId),
        };
      }
      if (!SETTINGS_PAGES.has(page as SettingsPageId)) {
        throw new Error(`未知设置页路由：${hash}`);
      }
      if (segments.length > 2) throw new Error(`无效设置页路由：${hash}`);
      return { type: 'settings', page: page as SettingsPageId };
    }
    default:
      throw new Error(`未知应用路由：${hash}`);
  }
}
export function formatAppRoute(route: AppRoute): string {
  switch (route.type) {
    case 'agentViewport':
      return `#/agent-viewport/${encodeURIComponent(route.threadId)}/${route.panel}`;
    case 'chat':
      return '#/chat';
    case 'conversation':
      return `#/chat/${encodeURIComponent(route.threadId)}`;
    case 'plugins': {
      const base = `#/plugins/${route.tab}`;
      if (route.detail === null) return base;
      if (route.page === 'marketplacePlugin') {
        const { marketplace, name } = route.reference;
        const source = marketplace.type === 'local' ? marketplace.path : marketplace.name;
        return `${base}/market/${marketplace.type}/${encodeURIComponent(source)}/${encodeURIComponent(name)}`;
      }
      if (route.page === 'extensionSettings') return `${base}/settings/general`;
      const prefix = route.source === 'installed' ? `${base}/installed` : base;
      const suffix = route.page === 'info' ? '/info' : '';
      return `${prefix}/${encodeURIComponent(route.detail)}${suffix}`;
    }
    case 'settings':
      if (route.page === 'model-provider') return `#/settings/model-provider/${route.providerId}`;
      if (route.page === 'phone-control-history') return '#/settings/device-use/phone-control-history';
      if (route.page === 'third-party-licenses') return '#/settings/about/licenses';
      if (route.page === 'ssh-connection') {
        return route.profileId === null
          ? '#/settings/execution/ssh'
          : `#/settings/execution/ssh/${encodeURIComponent(route.profileId)}`;
      }
      return route.page ? `#/settings/${route.page}` : '#/settings';
  }
}

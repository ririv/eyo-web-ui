import type { BaseClient } from '$lib/appServer/base-client';
import { createConfigApi } from '@ririv/codex-api';
import type { MarketplaceAddResponse } from '@ririv/codex-api/generated/v2/MarketplaceAddResponse';
import type { MarketplaceRemoveResponse } from '@ririv/codex-api/generated/v2/MarketplaceRemoveResponse';
import type { MarketplaceUpgradeResponse } from '@ririv/codex-api/generated/v2/MarketplaceUpgradeResponse';
import type { PluginMarketplaceEntry } from '@ririv/codex-api/generated/v2/PluginMarketplaceEntry';
import type { PluginSearchResponse } from '@ririv/codex-api/generated/v2/PluginSearchResponse';
import type { PluginReadResponse } from '@ririv/codex-api/generated/v2/PluginReadResponse';
import type { PluginInstallResponse } from '@ririv/codex-api/generated/v2/PluginInstallResponse';
import type { PluginInstalledResponse } from '@ririv/codex-api/generated/v2/PluginInstalledResponse';
import type { PluginSummary } from '@ririv/codex-api/generated/v2/PluginSummary';
import { invalidateMcpServerCatalog } from './mcpServerCatalog.svelte';
import { invalidateSkillsCatalog } from './skillsCatalog.svelte';
import { agentPluginPackages } from './agentPluginPackages';

export type MarketplacePluginRef = Readonly<{
  marketplace: { type: 'local'; path: string } | { type: 'remote'; name: string };
  name: string;
}>;

const HIDDEN_MARKETPLACE = 'infinity-local';
/** 后端本地结果最多 100 条，远程结果按 limit 分页；这里只取第一页。 */
const SEARCH_LIMIT = 100;

export type PluginMarketSource = Readonly<{
  id: string;
  name: string;
  displayName: string | null;
  curated: boolean;
  managed: 'git' | 'local' | null;
}>;
export type PluginMarketFilter = 'all' | 'uninstalled';
export type PluginMarketCursor = Readonly<{ marketplaceId: string; filter: PluginMarketFilter; after: string }>;
export type PluginMarketCard = Readonly<{
  id: string;
  name: string;
  displayName: string | null;
  shortDescription: string | null;
  installed: boolean;
}>;
export type CuratedSync = { type: 'idle' | 'checking' | 'downloading' | 'updating' | 'ready' | 'failed' };
export type PluginMarketSources = Readonly<{
  curatedSync: CuratedSync;
  sources: PluginMarketSource[];
  marketplaceLoadErrors: { marketplacePath: string; message: string }[];
}>;
export type PluginMarketPage = Readonly<{ items: PluginMarketCard[]; nextCursor: PluginMarketCursor | null }>;

export function marketSourceTitle(source: PluginMarketSource) {
  return source.displayName ?? source.name;
}

export function marketCard(plugin: PluginSummary): PluginMarketCard {
  return {
    id: plugin.id,
    name: plugin.name,
    displayName: plugin.interface?.displayName ?? null,
    shortDescription: plugin.interface?.shortDescription ?? null,
    installed: plugin.installed,
  };
}

export function localMarketPluginRef(source: PluginMarketSource, name: string): MarketplacePluginRef {
  return { marketplace: { type: 'local', path: source.id }, name };
}

export function marketplacePluginRef(market: Pick<PluginMarketplaceEntry, 'name' | 'path'>, name: string): MarketplacePluginRef {
  return {
    marketplace: market.path === null ? { type: 'remote', name: market.name } : { type: 'local', path: market.path },
    name,
  };
}

function rpcParams({ marketplace, name }: MarketplacePluginRef) {
  return marketplace.type === 'local'
    ? { marketplacePath: marketplace.path, pluginName: name }
    : { remoteMarketplaceName: marketplace.name, pluginName: name };
}

export function marketplacePluginName(plugin: PluginSummary) {
  return plugin.interface?.displayName || plugin.name;
}

export function canInstallMarketplacePlugin(plugin: PluginSummary) {
  return plugin.availability === 'AVAILABLE' && plugin.installPolicy !== 'NOT_AVAILABLE';
}

export function pluginMarketplace(bridge: Pick<BaseClient, 'rpc'>) {
  const packages = agentPluginPackages(bridge);
  const { appsList } = createConfigApi(bridge);
  return {
    async installed() {
      const response = await bridge.rpc<PluginInstalledResponse>('plugin/installed', {});
      return {
        ...response,
        marketplaces: response.marketplaces.filter(({ name }) => name !== HIDDEN_MARKETPLACE),
      };
    },
    sources() {
      return bridge.rpc<PluginMarketSources>('ext/pluginMarketplace/sources', {});
    },
    syncStatus() {
      return bridge.rpc<CuratedSync>('ext/pluginMarketplace/syncStatus', {});
    },
    retrySync() {
      return bridge.rpc<CuratedSync>('ext/pluginMarketplace/retrySync', {});
    },
    page(marketplaceId: string, filter: PluginMarketFilter, limit: number, cursor: PluginMarketCursor | null = null) {
      return bridge.rpc<PluginMarketPage>('ext/pluginMarketplace/page', { marketplaceId, filter, limit, cursor });
    },
    async search(searchTerm: string) {
      const { data } = await bridge.rpc<PluginSearchResponse>('plugin/search', { searchTerm, limit: SEARCH_LIMIT });
      return data.filter(({ marketplaceName }) => marketplaceName !== HIDDEN_MARKETPLACE);
    },
    add(source: string) {
      return bridge.rpc<MarketplaceAddResponse>('marketplace/add', { source });
    },
    async upgrade(marketplaceName: string) {
      const result = await bridge.rpc<MarketplaceUpgradeResponse>('marketplace/upgrade', { marketplaceName });
      if (result.upgradedRoots.length > 0) {
        invalidateMcpServerCatalog(bridge);
        invalidateSkillsCatalog(bridge);
      }
      if (result.errors.length > 0) throw new Error(result.errors.map(({ message }) => message).join('\n'));
    },
    remove(marketplaceName: string) {
      return bridge.rpc<MarketplaceRemoveResponse>('marketplace/remove', { marketplaceName });
    },
    async read(ref: MarketplacePluginRef) {
      const { plugin } = await bridge.rpc<PluginReadResponse>('plugin/read', rpcParams(ref));
      return plugin;
    },
    async install(ref: MarketplacePluginRef) {
      const result = await bridge.rpc<PluginInstallResponse>('plugin/install', rpcParams(ref));
      invalidateMcpServerCatalog(bridge);
      invalidateSkillsCatalog(bridge);
      return result;
    },
    async appIsAccessible(appId: string): Promise<boolean> {
      // 查找本次授权的应用，只在第一页刷新上游；后续页使用同一份缓存。
      let cursor: string | null = null;
      const seen = new Set<string>();
      do {
        const { data, nextCursor } = await appsList({ cursor, forceRefetch: cursor === null });
        const app = data.find(({ id }) => id === appId);
        if (app) return app.isAccessible;
        if (nextCursor !== null && seen.has(nextCursor)) throw new Error('授权状态查询返回了重复的游标');
        if (nextCursor !== null) seen.add(nextCursor);
        cursor = nextCursor;
      } while (cursor !== null);
      return false;
    },
    setEnabled: packages.setEnabled,
    uninstall: packages.uninstall,
  };
}

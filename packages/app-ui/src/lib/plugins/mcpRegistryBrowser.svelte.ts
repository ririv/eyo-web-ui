import { SvelteMap } from 'svelte/reactivity';
import type { BridgeClient } from '$lib/appServer';
import { MCP_REGISTRY_SOURCES_STORAGE_KEY } from '$lib/storageKeys';
import {
  BUILT_IN_MCP_REGISTRY_SOURCES,
  DEFAULT_MCP_REGISTRY_SOURCE_ID,
  parseMcpRegistryPage,
  type McpRegistryEntryRef,
  type McpRegistryServer,
  type McpRegistrySource,
} from './mcpRegistry';

type RegistryBridge = { rpc: (...args: Parameters<BridgeClient['rpc']>) => Promise<unknown> };
type StoredSources = { selectedId: string; custom: McpRegistrySource[] };
type ListState =
  | { type: 'idle' }
  | { type: 'loading' }
  | { type: 'ready' | 'loading-more'; sourceId: string; servers: McpRegistryServer[]; nextCursor: string | null }
  | { type: 'failed'; message: string };

const PAGE_SIZE = 30;

function readStoredSources(): StoredSources {
  const raw = localStorage.getItem(MCP_REGISTRY_SOURCES_STORAGE_KEY);
  if (raw === null) return { selectedId: DEFAULT_MCP_REGISTRY_SOURCE_ID, custom: [] };
  const value: unknown = JSON.parse(raw);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('MCP 市场源配置必须是对象');
  }
  const { selectedId, custom } = value as Record<string, unknown>;
  if (typeof selectedId !== 'string' || !Array.isArray(custom)) {
    throw new Error('MCP 市场源配置缺少 selectedId 或 custom');
  }
  return {
    selectedId,
    custom: custom.map((entry, index) => {
      const source = entry as Record<string, unknown>;
      if (typeof source?.id !== 'string' || typeof source.label !== 'string' || typeof source.baseUrl !== 'string') {
        throw new Error(`MCP 市场源 custom[${index}] 格式无效`);
      }
      return { id: source.id, label: source.label, baseUrl: source.baseUrl, builtIn: false };
    }),
  };
}

/** 规范化用户输入的市场地址，只接受 https 或本机 http。 */
export function normalizeMcpRegistryBaseUrl(input: string): URL {
  const url = new URL(input.trim());
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('市场地址必须使用 https');
  }
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/v0(\.1)?(\/servers)?$/, '');
  return url;
}

function createRegistryBrowser(bridge: RegistryBridge) {
  let stored = $state.raw(readStoredSources());
  let list = $state.raw<ListState>({ type: 'idle' });
  let query = $state('');
  let generation = 0;
  const known = new SvelteMap<string, SvelteMap<string, McpRegistryServer>>();

  function marketSources() {
    return [...BUILT_IN_MCP_REGISTRY_SOURCES, ...stored.custom];
  }

  function selectedSource() {
    // 浏览器状态跨页面保留，切源时直接读取刚保存的配置，避免复用旧页面的派生值。
    const { selectedId } = stored;
    return marketSources().find(({ id }) => id === selectedId) ?? BUILT_IN_MCP_REGISTRY_SOURCES[0]!;
  }

  function persist(next: StoredSources) {
    stored = next;
    localStorage.setItem(MCP_REGISTRY_SOURCES_STORAGE_KEY, JSON.stringify(next));
  }

  async function fetchPage(market: McpRegistrySource, cursor: string | null) {
    const response = await bridge.rpc('ext/mcpRegistry/list', {
      baseUrl: market.baseUrl,
      search: query.trim() || null,
      cursor,
      limit: PAGE_SIZE,
    });
    return parseMcpRegistryPage(response);
  }

  function remember(sourceId: string, servers: McpRegistryServer[]) {
    let entries = known.get(sourceId);
    if (!entries) {
      entries = new SvelteMap();
      known.set(sourceId, entries);
    }
    for (const server of servers) entries.set(server.name, server);
  }

  async function load() {
    const requestGeneration = ++generation;
    const market = selectedSource();
    list = { type: 'loading' };
    try {
      const page = await fetchPage(market, null);
      if (generation !== requestGeneration) return;
      // 过期响应不能更新列表，也不能写入详情缓存。
      remember(market.id, page.servers);
      list = { type: 'ready', sourceId: market.id, ...page };
    } catch (error) {
      if (generation !== requestGeneration) return;
      console.error('加载 MCP 市场失败', error);
      list = { type: 'failed', message: error instanceof Error ? error.message : String(error) };
    }
  }

  async function loadMore() {
    if (list.type !== 'ready' || !list.nextCursor) return;
    const requestGeneration = generation;
    const previous = list;
    const market = selectedSource();
    list = { ...previous, type: 'loading-more' };
    try {
      const page = await fetchPage(market, previous.nextCursor);
      if (generation !== requestGeneration) return;
      const names = new Set(previous.servers.map(({ name }) => name));
      const additions = page.servers.filter(({ name }) => !names.has(name));
      remember(previous.sourceId, additions);
      list = {
        type: 'ready',
        sourceId: previous.sourceId,
        servers: [...previous.servers, ...additions],
        nextCursor: page.nextCursor,
      };
    } catch (error) {
      if (generation !== requestGeneration) return;
      console.error('加载更多 MCP 服务失败', error);
      list = previous;
      throw error;
    }
  }

  return {
    get sources() { return marketSources(); },
    get source() { return selectedSource(); },
    get list() { return list; },
    get query() { return query; },
    server({ sourceId, name }: McpRegistryEntryRef) { return known.get(sourceId)?.get(name); },
    ensureLoaded() { if (list.type === 'idle') void load(); },
    search(next: string) {
      if (next === query) return;
      query = next;
      void load();
    },
    reload: load,
    loadMore,
    selectSource(id: string) {
      if (id === stored.selectedId) return;
      persist({ ...stored, selectedId: id });
      void load();
    },
    addSource(input: string) {
      const url = normalizeMcpRegistryBaseUrl(input);
      const baseUrl = url.toString().replace(/\/$/, '');
      const existing = marketSources().find((entry) => entry.baseUrl === baseUrl);
      const id = existing?.id ?? `custom:${baseUrl}`;
      persist({
        selectedId: id,
        custom: existing ? stored.custom : [...stored.custom, { id, label: url.host, baseUrl, builtIn: false }],
      });
      void load();
    },
    removeSource(id: string) {
      known.delete(id);
      persist({
        selectedId: stored.selectedId === id ? DEFAULT_MCP_REGISTRY_SOURCE_ID : stored.selectedId,
        custom: stored.custom.filter((entry) => entry.id !== id),
      });
      void load();
    },
  };
}

export type McpRegistryBrowser = ReturnType<typeof createRegistryBrowser>;
const browsers = new WeakMap<RegistryBridge, McpRegistryBrowser>();

export function mcpRegistryBrowserFor(bridge: RegistryBridge): McpRegistryBrowser {
  let browser = browsers.get(bridge);
  if (!browser) {
    browser = createRegistryBrowser(bridge);
    browsers.set(bridge, browser);
  }
  return browser;
}

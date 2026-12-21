import type { BridgeClient } from '$lib/appServer';
import type { McpServerStatus } from '@ririv/codex-api/generated/v2/McpServerStatus';
import { parseMcpServerConfigs, type McpConfig } from './mcpServerConfig';
import type { McpServerIconCache } from './mcpServerIcon';

export interface McpServerItem {
  name: string;
  tools: McpToolDirectory;
  iconCache: McpServerIconCache;
}

export type McpToolDirectory =
  | { type: 'loading' | 'disabled' | 'failed'; status: McpServerStatus | null }
  | { type: 'ready'; status: McpServerStatus };

type Snapshot = { servers: McpServerItem[]; configs: Record<string, McpConfig> };
type CatalogState = {
  type: 'idle' | 'reading-config' | 'discovering' | 'ready' | 'config-failed' | 'discovery-failed';
  snapshot: Snapshot;
};
type CatalogBridge = Pick<BridgeClient, 'mcpServerStatusList' | 'configRead'>;

function receivedTools(status: McpServerStatus | undefined, previous: McpServerStatus | null): McpToolDirectory {
  return !status || status.toolsError != null
    ? { type: 'failed', status: status ?? previous }
    : { type: 'ready', status };
}

function projectServers(
  previous: Snapshot,
  configs: Snapshot['configs'],
  discovery: { type: 'loading' | 'failed' } | { type: 'ready'; statuses: Map<string, McpServerStatus> },
): McpServerItem[] {
  const existing = new Map(previous.servers.map((server) => [server.name, server]));
  const discovered = discovery.type === 'ready'
    ? discovery.statuses.keys()
    : previous.servers.filter(({ name }) => !Object.hasOwn(previous.configs, name)).map(({ name }) => name);
  const names = new Set([...Object.keys(configs), ...discovered]);
  return [...names].sort((a, b) => a.localeCompare(b)).map((name) => {
    const old = existing.get(name);
    const status = old?.tools.status ?? null;
    const tools: McpToolDirectory = configs[name]?.enabled === false
      ? { type: 'disabled', status }
      : discovery.type === 'ready'
        ? receivedTools(discovery.statuses.get(name), status)
        : { type: discovery.type, status };
    return { name, tools, iconCache: old?.iconCache ?? new Map() };
  });
}

function createCatalog(bridge: CatalogBridge) {
  let state = $state.raw<CatalogState>({ type: 'idle', snapshot: { servers: [], configs: {} } });
  let generation = 0;
  let inFlight: Promise<void> | undefined;
  const serverRequests = new Map<string, Promise<void>>();

  function refresh() {
    if (inFlight) return inFlight;
    serverRequests.clear();
    const requestGeneration = ++generation;
    state = { type: 'reading-config', snapshot: state.snapshot };
    inFlight = Promise.resolve().then(async () => {
      try {
        try {
          const configuration = await bridge.configRead({ includeLayers: false });
          if (generation !== requestGeneration) return;
          const configs = parseMcpServerConfigs(configuration.config?.mcp_servers);
          const servers = projectServers(state.snapshot, configs, { type: 'loading' });
          // 先发布本地配置，开关和编辑不等远端 MCP 建连。
          state = { type: 'discovering', snapshot: { servers, configs } };
        } catch (error) {
          if (generation !== requestGeneration) return;
          console.error('读取 MCP 服务配置失败', error);
          state = { type: 'config-failed', snapshot: state.snapshot };
          return;
        }
        try {
          const { data } = await bridge.mcpServerStatusList({ detail: 'toolsAndAuthOnly' });
          if (generation !== requestGeneration) return;
          const { configs } = state.snapshot;
          const statuses = new Map(data.map((server) => [server.name, server]));
          const servers = projectServers(state.snapshot, configs, { type: 'ready', statuses });
          state = { type: 'ready', snapshot: { servers, configs } };
        } catch (error) {
          if (generation !== requestGeneration) return;
          console.error('查询 MCP 工具目录失败', error);
          const { configs } = state.snapshot;
          const servers = projectServers(state.snapshot, configs, { type: 'failed' });
          state = { type: 'discovery-failed', snapshot: { servers, configs } };
        }
      } finally {
        if (generation === requestGeneration) inFlight = undefined;
      }
    });
    return inFlight;
  }

  function updateTools(name: string, change: (tools: McpToolDirectory) => McpToolDirectory) {
    const { servers, configs } = state.snapshot;
    state = { ...state, snapshot: { configs, servers: servers.map((server) => server.name === name
      ? { ...server, tools: change(server.tools) }
      : server) } };
  }

  function refreshServer(name: string): Promise<void> | undefined {
    if (inFlight) return inFlight;
    const existing = serverRequests.get(name);
    if (existing) return existing;
    const server = state.snapshot.servers.find((entry) => entry.name === name);
    if (!server || server.tools.type === 'disabled') return;

    const requestGeneration = generation;
    updateTools(name, ({ status }) => ({ type: 'loading', status }));
    const request = Promise.resolve().then(async () => {
      try {
        const { data } = await bridge.mcpServerStatusList({ detail: 'toolsAndAuthOnly', serverName: name });
        if (generation !== requestGeneration) return;
        const status = data.find((entry) => entry.name === name);
        updateTools(name, (tools) => tools.type === 'disabled' ? tools : receivedTools(status, tools.status));
      } catch (error) {
        if (generation !== requestGeneration) return;
        console.error('查询 MCP 服务工具目录失败', error);
        updateTools(name, (tools) => tools.type === 'disabled' ? tools : { type: 'failed', status: tools.status });
      } finally {
        if (generation === requestGeneration) serverRequests.delete(name);
      }
    });
    serverRequests.set(name, request);
    return request;
  }

  function invalidate() {
    // 旧查询可能在写配置前已发出，不能覆盖修改后的列表。
    generation++;
    inFlight = undefined;
    serverRequests.clear();
    state = { type: 'idle', snapshot: state.snapshot };
  }

  return {
    get state() { return state; },
    ensureLoaded() {
      return state.type === 'ready' || state.type === 'discovery-failed' ? Promise.resolve() : refresh();
    },
    refresh,
    refreshServer,
    invalidate,
    setEnabled(name: string, enabled: boolean, tools: McpToolDirectory) {
      const { servers, configs } = state.snapshot;
      const config = configs[name];
      if (!config) return;
      const nextConfigs = { ...configs, [name]: { ...config, enabled } };
      const nextServers = servers.map((server) => server.name === name ? { ...server, tools } : server);
      state = { ...state, snapshot: { servers: nextServers, configs: nextConfigs } };
    },
  };
}

// 列表与详情在导航时会分别挂载；共用当前宿主的内存快照，不写本地存储。
const catalogs = new WeakMap<object, ReturnType<typeof createCatalog>>();

export function mcpServerCatalogFor(bridge: CatalogBridge) {
  let catalog = catalogs.get(bridge);
  if (!catalog) {
    catalog = createCatalog(bridge);
    catalogs.set(bridge, catalog);
  }
  return catalog;
}

export function invalidateMcpServerCatalog(bridge: object) {
  catalogs.get(bridge)?.invalidate();
}

export function refreshMcpServer(bridge: object, name: string) {
  return catalogs.get(bridge)?.refreshServer(name);
}

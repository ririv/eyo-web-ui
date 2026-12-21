import type { McpConfig } from './mcpServerConfig';

/** 兼容 MCP Registry `/v0.1/servers` 接口的市场源。 */
export interface McpRegistrySource {
  id: string;
  label: string;
  baseUrl: string;
  builtIn: boolean;
}

export const BUILT_IN_MCP_REGISTRY_SOURCES: readonly McpRegistrySource[] = [
  { id: 'github', label: 'GitHub', baseUrl: 'https://api.mcp.github.com', builtIn: true },
  { id: 'official', label: 'MCP Registry', baseUrl: 'https://registry.modelcontextprotocol.io', builtIn: true },
];
export const DEFAULT_MCP_REGISTRY_SOURCE_ID = 'github';

export interface McpRegistryEntryRef {
  sourceId: string;
  name: string;
}

/** 用户在添加时需要填写的一项值，来自市场条目里的模板变量。 */
export interface McpRegistryInput {
  key: string;
  description: string | null;
  required: boolean;
  secret: boolean;
  defaultValue: string;
  choices: string[];
}

/** 一段带 `{变量}` 占位的值；可选且变量未填写时整段省略。 */
interface Slot {
  template: string;
  required: boolean;
}

type NamedSlot = { name: string; slot: Slot };
type Argument = { name: string | null; slot: Slot | null };

export type McpRegistryConnection =
  | { type: 'remote'; url: string; headers: NamedSlot[]; inputs: McpRegistryInput[] }
  | {
      type: 'package';
      registryType: 'npm' | 'pypi' | 'oci';
      identifier: string;
      version: string | null;
      runtimeArguments: Argument[];
      packageArguments: Argument[];
      environmentVariables: NamedSlot[];
      inputs: McpRegistryInput[];
    };

export interface McpRegistryServer {
  name: string;
  title: string;
  description: string | null;
  version: string | null;
  websiteUrl: string | null;
  repositoryUrl: string | null;
  iconUrl: string | null;
  githubStars: number | null;
  /** 本应用能直接配置的连接方式，按推荐顺序排列；为空表示只能手动配置。 */
  connections: McpRegistryConnection[];
}

export interface McpRegistryPage {
  servers: McpRegistryServer[];
  nextCursor: string | null;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function records(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

const PLACEHOLDER = /\{([^{}]+)\}/g;

function input(key: string, source: JsonRecord, required: boolean): McpRegistryInput {
  return {
    key,
    description: text(source.description),
    required,
    secret: source.isSecret === true,
    defaultValue: typeof source.default === 'string' ? source.default : '',
    choices: Array.isArray(source.choices) ? source.choices.filter((choice) => typeof choice === 'string') : [],
  };
}

/** 把带 value 模板或需要用户直接填写的字段统一成模板，并登记需要填写的变量。 */
function slot(source: JsonRecord, fallbackKey: string, inputs: Map<string, McpRegistryInput>): Slot {
  const required = source.isRequired === true;
  const value = typeof source.value === 'string' ? source.value : null;
  if (value === null) {
    if (!inputs.has(fallbackKey)) inputs.set(fallbackKey, input(fallbackKey, source, required));
    return { template: `{${fallbackKey}}`, required };
  }
  const variables = isRecord(source.variables) ? source.variables : {};
  for (const [, key] of value.matchAll(PLACEHOLDER)) {
    const variable = isRecord(variables[key]) ? variables[key] : {};
    if (!inputs.has(key)) {
      inputs.set(key, input(key, { description: source.description, ...variable }, required && variable.isRequired !== false));
    }
  }
  return { template: value, required };
}

function namedSlots(value: unknown, inputs: Map<string, McpRegistryInput>, header = false): NamedSlot[] {
  return records(value).flatMap((entry) => {
    const name = text(entry.name);
    if (!name) return [];
    // 未给模板的 Authorization 约定为 Bearer 令牌，只让用户填写令牌本身。
    if (header && name.toLowerCase() === 'authorization' && typeof entry.value !== 'string') {
      return [{ name, slot: slot({ ...entry, value: 'Bearer {token}', variables: { token: entry } }, 'token', inputs) }];
    }
    return [{ name, slot: slot(entry, name, inputs) }];
  });
}

function argumentsOf(value: unknown, inputs: Map<string, McpRegistryInput>): Argument[] {
  return records(value).flatMap((entry): Argument[] => {
    const name = entry.type === 'named' ? text(entry.name) : null;
    if (entry.type === 'named' && !name) return [];
    const key = text(entry.valueHint) ?? name?.replace(/^-+/, '') ?? 'value';
    return [{ name, slot: slot(entry, key, inputs) }];
  });
}

function connections(server: JsonRecord): McpRegistryConnection[] {
  // Codex 只支持 streamable HTTP 与 stdio；SSE 远程服务不列为可配置方式。
  const remotes = records(server.remotes).flatMap((remote): McpRegistryConnection[] => {
    const url = text(remote.url);
    if (remote.type !== 'streamable-http' || !url) return [];
    const inputs = new Map<string, McpRegistryInput>();
    const headers = namedSlots(remote.headers, inputs, true);
    return [{ type: 'remote', url, headers, inputs: [...inputs.values()] }];
  });
  const packages = records(server.packages).flatMap((entry): McpRegistryConnection[] => {
    const identifier = text(entry.identifier);
    const registryType = entry.registryType;
    const transport = isRecord(entry.transport) ? entry.transport.type : undefined;
    if (!identifier || transport !== 'stdio') return [];
    if (registryType !== 'npm' && registryType !== 'pypi' && registryType !== 'oci') return [];
    const inputs = new Map<string, McpRegistryInput>();
    return [{
      type: 'package', registryType, identifier, version: text(entry.version),
      runtimeArguments: argumentsOf(entry.runtimeArguments, inputs),
      packageArguments: argumentsOf(entry.packageArguments, inputs),
      environmentVariables: namedSlots(entry.environmentVariables, inputs),
      inputs: [...inputs.values()],
    }];
  });
  return [...remotes, ...packages];
}

function githubMeta(meta: unknown): JsonRecord | null {
  if (!isRecord(meta)) return null;
  const provided = meta['io.modelcontextprotocol.registry/publisher-provided'];
  return isRecord(provided) && isRecord(provided.github) ? provided.github : null;
}

function iconUrl(server: JsonRecord, github: JsonRecord | null): string | null {
  const icon = records(server.icons).find((entry) => text(entry.src)?.startsWith('https://'));
  return text(icon?.src) ?? text(github?.preferredImage);
}

function parseServer(entry: JsonRecord): McpRegistryServer | null {
  const server = isRecord(entry.server) ? entry.server : null;
  const name = text(server?.name);
  if (!server || !name) return null;
  const github = githubMeta(server._meta);
  const stars = github?.stargazerCount;
  const repository = isRecord(server.repository) ? text(server.repository.url) : null;
  return {
    name,
    title: text(server.title) ?? text(github?.displayName) ?? name.slice(name.lastIndexOf('/') + 1),
    description: text(server.description),
    version: text(server.version),
    websiteUrl: text(server.websiteUrl),
    repositoryUrl: repository,
    iconUrl: iconUrl(server, github),
    githubStars: typeof stars === 'number' && Number.isSafeInteger(stars) && stars >= 0 ? stars : null,
    connections: connections(server),
  };
}

/** 解析 `/v0.1/servers` 响应，丢弃缺少名称的条目。 */
export function parseMcpRegistryPage(value: unknown): McpRegistryPage {
  if (!isRecord(value) || !Array.isArray(value.servers)) {
    throw new Error('MCP 市场返回的数据不是有效的服务列表');
  }
  const metadata = isRecord(value.metadata) ? value.metadata : {};
  return {
    servers: records(value.servers).flatMap((entry) => parseServer(entry) ?? []),
    nextCursor: text(metadata.nextCursor),
  };
}

/** 生成不与已有配置冲突的服务名；配置键不能包含点号。 */
export function mcpRegistryConfigName(server: McpRegistryServer, existing: Iterable<string>): string {
  const base = server.name.slice(server.name.lastIndexOf('/') + 1)
    .toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'mcp';
  const taken = new Set(existing);
  if (!taken.has(base)) return base;
  let index = 2;
  while (taken.has(`${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export type McpRegistryValues = Record<string, string>;

export function mcpRegistryInitialValues(connection: McpRegistryConnection): McpRegistryValues {
  return Object.fromEntries(connection.inputs.map(({ key, defaultValue }) => [key, defaultValue]));
}

/** 必填但尚未填写的变量。 */
export function mcpRegistryMissingInputs(connection: McpRegistryConnection, values: McpRegistryValues): string[] {
  return connection.inputs.filter(({ key, required }) => required && !values[key]?.trim()).map(({ key }) => key);
}

/** 代入变量；可选字段只要有变量未填写就整段省略。 */
function render(slot: Slot, values: McpRegistryValues): string | null {
  let complete = true;
  const result = slot.template.replace(PLACEHOLDER, (_, key: string) => {
    const value = values[key]?.trim() ?? '';
    if (!value) complete = false;
    return value;
  });
  return complete || slot.required ? result : null;
}

function renderArguments(args: Argument[], values: McpRegistryValues): string[] {
  return args.flatMap(({ name, slot: value }) => {
    const rendered = value ? render(value, values) : null;
    if (value && rendered === null) return [];
    return [...(name ? [name] : []), ...(rendered ? [rendered] : [])];
  });
}

function renderNamed(entries: NamedSlot[], values: McpRegistryValues): Record<string, string> {
  return Object.fromEntries(entries.flatMap(({ name, slot: value }) => {
    const rendered = render(value, values);
    return rendered === null ? [] : [[name, rendered]];
  }));
}

function packageCommand(
  connection: Extract<McpRegistryConnection, { type: 'package' }>,
  env: Record<string, string>,
  values: McpRegistryValues,
) {
  const { identifier, version } = connection;
  const runtime = renderArguments(connection.runtimeArguments, values);
  const packageArgs = renderArguments(connection.packageArguments, values);
  switch (connection.registryType) {
    case 'npm':
      return { command: 'npx', args: ['-y', ...runtime, version ? `${identifier}@${version}` : identifier, ...packageArgs] };
    case 'pypi':
      return { command: 'uvx', args: [...runtime, version ? `${identifier}==${version}` : identifier, ...packageArgs] };
    case 'oci': {
      const image = version && !identifier.slice(identifier.lastIndexOf('/') + 1).includes(':')
        ? `${identifier}:${version}` : identifier;
      // 容器内的环境变量需要通过 -e 名称从 Codex 进程透传进去。
      const passEnv = Object.keys(env).flatMap((name) => ['-e', name]);
      return { command: 'docker', args: ['run', '-i', '--rm', ...runtime, ...passEnv, image, ...packageArgs] };
    }
  }
}

/** 用市场提供的连接方式和用户填写的变量生成完整配置。 */
export function mcpRegistryBuildConfig(
  connection: McpRegistryConnection,
  name: string,
  values: McpRegistryValues,
): McpConfig {
  if (connection.type === 'remote') {
    return {
      transport: 'streamable_http', name, url: connection.url,
      httpHeaders: renderNamed(connection.headers, values), envHttpHeaders: {}, enabled: true,
    };
  }
  const env = renderNamed(connection.environmentVariables, values);
  return { transport: 'stdio', name, ...packageCommand(connection, env, values), env, enabled: true };
}

/** 判断市场条目是否已配置：远程地址或包名出现在现有配置中。 */
export function isMcpRegistryServerConfigured(
  server: McpRegistryServer,
  configs: Iterable<McpConfig>,
): boolean {
  const list = [...configs];
  return server.connections.some((connection) => list.some((config) => connection.type === 'remote'
    ? config.transport === 'streamable_http' && config.url === connection.url
    : config.transport === 'stdio' && config.args.some((arg) => arg === connection.identifier
      || arg.startsWith(`${connection.identifier}@`) || arg.startsWith(`${connection.identifier}==`))));
}

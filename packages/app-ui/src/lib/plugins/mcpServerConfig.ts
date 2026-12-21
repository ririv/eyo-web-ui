import type { JsonValue } from '@ririv/codex-api/generated/serde_json/JsonValue';

export type McpConfig =
  | { transport: 'stdio'; name: string; command: string; args: string[]; env: Record<string, string>; cwd?: string; enabled: boolean }
  | { transport: 'streamable_http'; name: string; url: string; bearerTokenEnvVar?: string; httpHeaders: Record<string, string>; envHttpHeaders: Record<string, string>; enabled: boolean };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  ));
}

function normalizeConfig(name: string, raw: Record<string, unknown>): McpConfig | null {
  const enabled = raw.enabled !== false;
  if (typeof raw.command === 'string') {
    return {
      transport: 'stdio', name, command: raw.command,
      args: Array.isArray(raw.args) ? raw.args.filter((entry): entry is string => typeof entry === 'string') : [],
      env: stringRecord(raw.env), cwd: typeof raw.cwd === 'string' ? raw.cwd : undefined, enabled,
    };
  }
  if (typeof raw.url === 'string') {
    return {
      transport: 'streamable_http', name, url: raw.url,
      bearerTokenEnvVar: typeof raw.bearer_token_env_var === 'string' ? raw.bearer_token_env_var : undefined,
      httpHeaders: stringRecord(raw.http_headers), envHttpHeaders: stringRecord(raw.env_http_headers), enabled,
    };
  }
  return null;
}

export function parseMcpServerConfigs(value: unknown): Record<string, McpConfig> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([name, raw]) => {
    const config = isRecord(raw) ? normalizeConfig(name, raw) : null;
    return config ? [[name, config]] : [];
  }));
}

export function serializeMcpConfig(config: McpConfig): JsonValue {
  if (config.transport === 'stdio') {
    return {
      command: config.command, args: [...config.args], env: { ...config.env },
      ...(config.cwd ? { cwd: config.cwd } : {}), enabled: config.enabled,
    };
  }
  return {
    url: config.url,
    ...(config.bearerTokenEnvVar ? { bearer_token_env_var: config.bearerTokenEnvVar } : {}),
    http_headers: { ...config.httpHeaders }, env_http_headers: { ...config.envHttpHeaders }, enabled: config.enabled,
  };
}

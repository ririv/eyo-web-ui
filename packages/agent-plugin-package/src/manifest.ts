import {
  AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
  type AgentPluginAuthor,
  type AgentPluginExtensionData,
  type AgentPluginManifest,
  type AgentPluginManifestError,
  type AgentPluginManifestParseResult,
  type AgentPluginManifestWarning,
} from './types';

const MANIFEST_FIELDS = new Set([
  '$schema',
  'name',
  'version',
  'description',
  'author',
  'homepage',
  'repository',
  'license',
  'keywords',
  'extensions',
]);
const AUTHOR_FIELDS = new Set(['name', 'email', 'url']);
const PLUGIN_NAME_PATTERN = /^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOptionalString(
  source: Record<string, unknown>,
  field: string,
  errors: AgentPluginManifestError[],
): string | undefined {
  const value = source[field];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    errors.push({ type: 'invalidField', path: field, reason: '必须是字符串' });
    return undefined;
  }
  return value;
}

function readAuthor(
  value: unknown,
  errors: AgentPluginManifestError[],
): AgentPluginAuthor | undefined {
  if (value === undefined) return undefined;
  if (!isObject(value)) {
    errors.push({ type: 'invalidField', path: 'author', reason: '必须是对象' });
    return undefined;
  }
  for (const field of Object.keys(value)) {
    if (!AUTHOR_FIELDS.has(field)) {
      errors.push({ type: 'invalidField', path: `author.${field}`, reason: '字段不受支持' });
    }
  }
  const name = readOptionalString(value, 'name', errors);
  const email = readOptionalString(value, 'email', errors);
  const url = readOptionalString(value, 'url', errors);
  return {
    ...(name !== undefined ? { name } : {}),
    ...(email !== undefined ? { email } : {}),
    ...(url !== undefined ? { url } : {}),
  };
}

function readKeywords(
  value: unknown,
  errors: AgentPluginManifestError[],
): readonly string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    errors.push({ type: 'invalidField', path: 'keywords', reason: '必须是字符串数组' });
    return undefined;
  }
  return value;
}

function readExtensions(
  value: unknown,
  warnings: AgentPluginManifestWarning[],
  errors: AgentPluginManifestError[],
): Readonly<Record<string, AgentPluginExtensionData>> | undefined {
  if (value === undefined) return undefined;
  if (!isObject(value)) {
    warnings.push({ type: 'ignoredExtensions', reason: 'extensions 必须是对象' });
    return undefined;
  }
  const extensions: Record<string, AgentPluginExtensionData> = {};
  for (const [namespace, extension] of Object.entries(value)) {
    if (!isObject(extension)) {
      errors.push({
        type: 'invalidField',
        path: `extensions.${namespace}`,
        reason: '扩展数据必须是对象',
      });
      continue;
    }
    extensions[namespace] = extension;
  }
  return extensions;
}

export function parseAgentPluginManifest(value: unknown): AgentPluginManifestParseResult {
  const warnings: AgentPluginManifestWarning[] = [];
  const errors: AgentPluginManifestError[] = [];
  if (!isObject(value)) return { type: 'invalid', errors: [{ type: 'invalidRoot' }], warnings };

  for (const field of Object.keys(value)) {
    if (!MANIFEST_FIELDS.has(field)) warnings.push({ type: 'unknownField', field });
  }
  if (value.$schema !== AGENT_PLUGIN_MANIFEST_SCHEMA_1_0) {
    errors.push({ type: 'unsupportedSchema', schema: value.$schema });
  }

  const name = value.name;
  if (typeof name !== 'string') {
    errors.push({ type: 'invalidField', path: 'name', reason: '必须是字符串' });
  } else if (name.length < 1 || name.length > 64 || !PLUGIN_NAME_PATTERN.test(name)) {
    errors.push({ type: 'invalidField', path: 'name', reason: '不符合 Agent Plugins 名称规则' });
  }

  const version = readOptionalString(value, 'version', errors);
  const description = readOptionalString(value, 'description', errors);
  const author = readAuthor(value.author, errors);
  const homepage = readOptionalString(value, 'homepage', errors);
  const repository = readOptionalString(value, 'repository', errors);
  const license = readOptionalString(value, 'license', errors);
  const keywords = readKeywords(value.keywords, errors);
  const extensions = readExtensions(value.extensions, warnings, errors);
  if (errors.length > 0 || typeof name !== 'string') return { type: 'invalid', errors, warnings };

  const manifest: AgentPluginManifest = {
    $schema: AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
    name,
    ...(version !== undefined ? { version } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(author !== undefined ? { author } : {}),
    ...(homepage !== undefined ? { homepage } : {}),
    ...(repository !== undefined ? { repository } : {}),
    ...(license !== undefined ? { license } : {}),
    ...(keywords !== undefined ? { keywords } : {}),
    ...(extensions !== undefined ? { extensions } : {}),
  };
  return { type: 'valid', manifest, warnings };
}

export function parseAgentPluginManifestJson(json: string): AgentPluginManifestParseResult {
  try {
    return parseAgentPluginManifest(JSON.parse(json));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { type: 'invalid', errors: [{ type: 'invalidJson', reason }], warnings: [] };
  }
}

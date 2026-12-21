import {
  AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
  parseAgentPluginManifest,
  type AgentPluginManifest,
} from '@ririv/agent-plugin-package';
import {
  PLUGIN_RUNTIME_EXTENSION_NAMESPACE,
  parsePluginRuntimeExtension,
} from '@ririv/app-plugin-protocol';
import type {
  DynamicClientPackage,
  DynamicPluginAppearance,
  DynamicPluginAsset,
  PortableDynamicClientPlugin,
} from './dynamicTypes';
import {
  APP_PLUGIN_CAPABILITIES,
  parseAppPluginCapabilities,
  type AppPluginCapability,
  type LocalizedText,
} from './types';

export const DYNAMIC_CLIENT_PLUGIN_BUNDLE_FORMAT = 'app.dynamic-client-plugin';
export const DYNAMIC_CLIENT_PLUGIN_BUNDLE_VERSION = 2;
const CLIENT_ENTRY = './client/index.js';

type BundleFile = Readonly<{
  mediaType: string;
  encoding: 'utf8' | 'base64';
  content: string;
}>;

export type DynamicClientPluginBundle = Readonly<{
  format: typeof DYNAMIC_CLIENT_PLUGIN_BUNDLE_FORMAT;
  bundleVersion: typeof DYNAMIC_CLIENT_PLUGIN_BUNDLE_VERSION;
  manifest: AgentPluginManifest;
  metadata: Readonly<{
    name: LocalizedText;
    purpose: LocalizedText;
    appearance: DynamicPluginAppearance;
    capabilities: readonly AppPluginCapability[];
  }>;
  files: Readonly<Record<string, BundleFile>>;
}>;

function objectValue(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${path} 必须是对象`);
  }
  return value as Record<string, unknown>;
}

function stringValue(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`${path} 必须是非空字符串`);
  return value;
}

function localizedText(value: unknown, path: string): LocalizedText {
  const object = objectValue(value, path);
  return Object.freeze({
    en: stringValue(object.en, `${path}.en`),
    zh: stringValue(object.zh, `${path}.zh`),
  });
}

function appearance(value: unknown): DynamicPluginAppearance {
  const object = objectValue(value, 'metadata.appearance');
  if (object.type !== 'emoji') throw new Error('metadata.appearance.type 必须是 emoji');
  return Object.freeze({
    type: 'emoji',
    value: stringValue(object.value, 'metadata.appearance.value'),
  });
}

function isAssetPath(path: string): boolean {
  if (!path.startsWith('./assets/') || path.includes('\\')) return false;
  const segments = path.slice(2).split('/');
  return segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

function bundleFile(value: unknown, path: string): BundleFile {
  const object = objectValue(value, path);
  const mediaType = stringValue(object.mediaType, `${path}.mediaType`);
  if (!/^[\w.+-]+\/[\w.+-]+$/.test(mediaType)) throw new Error(`${path}.mediaType 格式无效`);
  if (object.encoding !== 'utf8' && object.encoding !== 'base64') {
    throw new Error(`${path}.encoding 必须是 utf8 或 base64`);
  }
  const content = stringValue(object.content, `${path}.content`);
  if (
    object.encoding === 'base64' &&
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(content)
  ) {
    throw new Error(`${path}.content 不是有效的 base64`);
  }
  return Object.freeze({ mediaType, encoding: object.encoding, content });
}

export function createDynamicClientPluginBundle(
  pkg: DynamicClientPackage,
): DynamicClientPluginBundle {
  const manifest: AgentPluginManifest = Object.freeze({
    $schema: AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
    name: pkg.pluginId,
    version: pkg.packageId,
    description: pkg.purpose.en,
    keywords: Object.freeze(['app-ui', 'dynamic-plugin']),
    extensions: Object.freeze({
      [PLUGIN_RUNTIME_EXTENSION_NAMESPACE]: Object.freeze({
        runtime: 'dynamic',
        client: CLIENT_ENTRY,
      }),
    }),
  });
  const files: Record<string, BundleFile> = {
    [CLIENT_ENTRY]: Object.freeze({
      mediaType: 'text/javascript',
      encoding: 'utf8',
      content: pkg.code.client,
    }),
  };
  for (const asset of pkg.assets) {
    if (!isAssetPath(asset.path)) throw new Error(`动态插件资源路径无效：${asset.path}`);
    if (files[asset.path]) throw new Error(`动态插件资源路径重复：${asset.path}`);
    files[asset.path] = Object.freeze({
      mediaType: asset.mediaType,
      encoding: asset.encoding,
      content: asset.content,
    });
  }
  return Object.freeze({
    format: DYNAMIC_CLIENT_PLUGIN_BUNDLE_FORMAT,
    bundleVersion: DYNAMIC_CLIENT_PLUGIN_BUNDLE_VERSION,
    manifest,
    metadata: Object.freeze({
      name: Object.freeze({ ...pkg.name }),
      purpose: Object.freeze({ ...pkg.purpose }),
      appearance: Object.freeze({ ...pkg.appearance }),
      capabilities: Object.freeze([...pkg.capabilities]),
    }),
    files: Object.freeze(files),
  });
}

export function stringifyDynamicClientPluginBundle(pkg: DynamicClientPackage): string {
  return JSON.stringify(createDynamicClientPluginBundle(pkg), null, 2);
}

export function parseDynamicClientPluginBundle(value: unknown): PortableDynamicClientPlugin {
  const root = objectValue(value, 'bundle');
  if (root.format !== DYNAMIC_CLIENT_PLUGIN_BUNDLE_FORMAT)
    throw new Error('动态插件包格式不受支持');
  if (root.bundleVersion !== DYNAMIC_CLIENT_PLUGIN_BUNDLE_VERSION) {
    throw new Error('动态插件包版本不受支持');
  }

  const manifestResult = parseAgentPluginManifest(root.manifest);
  if (manifestResult.type === 'invalid') {
    throw new Error(`plugin.json 无效：${JSON.stringify(manifestResult.errors)}`);
  }
  const runtimeResult = parsePluginRuntimeExtension(manifestResult.manifest);
  if (runtimeResult.type !== 'valid' || runtimeResult.extension.type !== 'dynamic') {
    throw new Error('动态插件包必须声明 Eyo dynamic 运行时');
  }

  const metadata = objectValue(root.metadata, 'metadata');
  const files = objectValue(root.files, 'files');
  const entryPath = runtimeResult.extension.entries.client;
  const entry = bundleFile(files[entryPath], `files.${entryPath}`);
  if (entry.encoding !== 'utf8' || entry.mediaType !== 'text/javascript') {
    throw new Error('动态插件入口必须是 UTF-8 JavaScript');
  }

  const assets: DynamicPluginAsset[] = [];
  for (const [path, value] of Object.entries(files)) {
    if (path === entryPath) continue;
    if (!isAssetPath(path)) throw new Error(`动态插件包包含不受支持的文件：${path}`);
    const file = bundleFile(value, `files.${path}`);
    assets.push(Object.freeze({ path, ...file }));
  }

  return Object.freeze({
    name: localizedText(metadata.name, 'metadata.name'),
    purpose: localizedText(metadata.purpose, 'metadata.purpose'),
    appearance: appearance(metadata.appearance),
    capabilities: parseAppPluginCapabilities(metadata.capabilities, 'metadata.capabilities'),
    code: { type: 'client', client: entry.content },
    assets: Object.freeze(assets),
  });
}

export function parseDynamicClientPluginBundleJson(json: string): PortableDynamicClientPlugin {
  try {
    return parseDynamicClientPluginBundle(JSON.parse(json));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`动态插件包不是有效 JSON：${error.message}`);
    throw error;
  }
}

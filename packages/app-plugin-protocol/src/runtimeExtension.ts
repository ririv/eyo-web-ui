import type { AgentPluginManifest } from '@ririv/agent-plugin-package';

// 清单键必须与宿主的标准包审查规则一致。
export const PLUGIN_RUNTIME_EXTENSION_NAMESPACE = 'io.github.ririv.app.runtime';

export type PluginRuntimeExtension =
  | Readonly<{ type: 'node'; entry: string }>
  | Readonly<{ type: 'appUi'; entry: string }>
  | Readonly<{
      type: 'dynamic';
      entries: Readonly<{ type: 'client'; client: string }>;
    }>;

export type PluginRuntimeExtensionError =
  | Readonly<{ type: 'invalidField'; path: string; reason: string }>
  | Readonly<{ type: 'unknownField'; field: string }>;

export type PluginRuntimeExtensionParseResult =
  | Readonly<{ type: 'absent' }>
  | Readonly<{ type: 'valid'; extension: PluginRuntimeExtension }>
  | Readonly<{ type: 'invalid'; errors: readonly PluginRuntimeExtensionError[] }>;

const EXTENSION_FIELDS = new Set(['runtime', 'entry', 'client']);

function isPluginRelativePath(value: string): boolean {
  if (!value.startsWith('./') || value.includes('\\')) return false;
  const segments = value.slice(2).split('/');
  return (
    segments.length > 0 &&
    segments.every((segment) => segment !== '' && segment !== '.' && segment !== '..')
  );
}

export function parsePluginRuntimeExtension(
  manifest: AgentPluginManifest,
): PluginRuntimeExtensionParseResult {
  const value = manifest.extensions?.[PLUGIN_RUNTIME_EXTENSION_NAMESPACE];
  if (!value) return { type: 'absent' };

  const errors: PluginRuntimeExtensionError[] = [];
  for (const field of Object.keys(value)) {
    if (!EXTENSION_FIELDS.has(field)) errors.push({ type: 'unknownField', field });
  }
  if (value.runtime !== 'node' && value.runtime !== 'app-ui' && value.runtime !== 'dynamic') {
    errors.push({
      type: 'invalidField',
      path: 'runtime',
      reason: '必须是 node、app-ui 或 dynamic',
    });
  }
  if (value.runtime === 'dynamic') {
    if (value.entry !== undefined) {
      errors.push({ type: 'invalidField', path: 'entry', reason: 'dynamic 运行时不使用单一入口' });
    }
    const client =
      typeof value.client === 'string' && isPluginRelativePath(value.client) ? value.client : null;
    if (!client) {
      errors.push({ type: 'invalidField', path: 'client', reason: '必须声明有效的界面入口' });
    }
    if (errors.length > 0 || !client) return { type: 'invalid', errors };
    return {
      type: 'valid',
      extension: {
        type: 'dynamic',
        entries: { type: 'client', client },
      },
    };
  }
  if (value.client !== undefined) {
    errors.push({
      type: 'invalidField',
      path: 'client',
      reason: '只有 dynamic 运行时可以声明 Client 入口',
    });
  }
  if (typeof value.entry !== 'string' || !isPluginRelativePath(value.entry)) {
    errors.push({
      type: 'invalidField',
      path: 'entry',
      reason: '必须是不能逃逸插件根目录的 ./ 相对路径',
    });
  }
  if (
    errors.length > 0 ||
    typeof value.entry !== 'string' ||
    (value.runtime !== 'node' && value.runtime !== 'app-ui')
  ) {
    return { type: 'invalid', errors };
  }
  return {
    type: 'valid',
    extension: {
      type: value.runtime === 'node' ? 'node' : 'appUi',
      entry: value.entry,
    },
  };
}

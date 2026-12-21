import { describe, expect, it } from 'vitest';
import {
  AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
  parseAgentPluginManifest,
  parseAgentPluginManifestJson,
} from './index';

describe('Agent Plugins 1.0 manifest', () => {
  it('解析带应用运行时扩展的有效清单', () => {
    const result = parseAgentPluginManifest({
      $schema: AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
      name: 'workspace-tools',
      version: '1.0.0',
      extensions: {
        'io.github.ririv.app.runtime': {
          runtime: 'node',
          entry: './dist/index.mjs',
        },
      },
    });

    expect(result.type).toBe('valid');
    if (result.type !== 'valid') throw new Error('清单应当有效');
    expect(result.manifest.extensions?.['io.github.ririv.app.runtime']).toEqual({
      runtime: 'node',
      entry: './dist/index.mjs',
    });
  });

  it('报告并忽略未知字段和非对象 extensions', () => {
    const result = parseAgentPluginManifest({
      $schema: AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
      name: 'workspace-tools',
      unexpected: true,
      extensions: 'invalid',
    });

    expect(result).toEqual({
      type: 'valid',
      manifest: {
        $schema: AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
        name: 'workspace-tools',
      },
      warnings: [
        { type: 'unknownField', field: 'unexpected' },
        { type: 'ignoredExtensions', reason: 'extensions 必须是对象' },
      ],
    });
  });

  it('拒绝不支持的版本和非法插件名称', () => {
    const result = parseAgentPluginManifest({
      $schema: 'https://agent-plugins.org/schemas/2.0.0/plugin.schema.json',
      name: 'Invalid--Name',
    });

    expect(result.type).toBe('invalid');
    if (result.type !== 'invalid') throw new Error('清单应当无效');
    expect(result.errors.map((error) => error.type)).toEqual(['unsupportedSchema', 'invalidField']);
  });

  it('将 JSON 语法错误建模为无效清单', () => {
    const result = parseAgentPluginManifestJson('{');
    expect(result.type).toBe('invalid');
    if (result.type !== 'invalid') throw new Error('清单应当无效');
    expect(result.errors[0]?.type).toBe('invalidJson');
  });
});

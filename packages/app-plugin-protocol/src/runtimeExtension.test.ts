import {
  AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
  type AgentPluginManifest,
} from '@ririv/agent-plugin-package';
import { describe, expect, it } from 'vitest';
import {
  parsePluginRuntimeExtension,
} from './runtimeExtension';

function createManifest(extension?: Record<string, unknown>): AgentPluginManifest {
  return {
    $schema: AGENT_PLUGIN_MANIFEST_SCHEMA_1_0,
    name: 'dynamic-plugin',
    ...(extension ? { extensions: { 'io.github.ririv.app.runtime': extension } } : {}),
  };
}

describe('应用插件运行时扩展', () => {
  it('区分没有自定义运行时扩展的可移植插件', () => {
    expect(parsePluginRuntimeExtension(createManifest())).toEqual({ type: 'absent' });
  });

  it('解析 Node ESM 入口', () => {
    expect(
      parsePluginRuntimeExtension(createManifest({ runtime: 'node', entry: './dist/index.mjs' })),
    ).toEqual({ type: 'valid', extension: { type: 'node', entry: './dist/index.mjs' } });
  });

  it('将 app-ui 入口建模为独立运行时类型', () => {
    expect(
      parsePluginRuntimeExtension(createManifest({ runtime: 'app-ui', entry: './src/index.ts' })),
    ).toEqual({ type: 'valid', extension: { type: 'appUi', entry: './src/index.ts' } });
  });

  it('拒绝动态 Host 入口', () => {
    expect(
      parsePluginRuntimeExtension(
        createManifest({
          runtime: 'dynamic',
          host: './host/index.js',
          client: './client/index.js',
        }),
      ),
    ).toMatchObject({ type: 'invalid', errors: [{ type: 'unknownField', field: 'host' }] });
  });

  it('拒绝没有入口的动态运行时', () => {
    expect(parsePluginRuntimeExtension(createManifest({ runtime: 'dynamic' })).type).toBe(
      'invalid',
    );
  });

  it('拒绝逃逸插件根目录和未知字段', () => {
    const result = parsePluginRuntimeExtension(
      createManifest({ runtime: 'node', entry: '../index.mjs', implicit: true }),
    );
    expect(result.type).toBe('invalid');
    if (result.type !== 'invalid') throw new Error('扩展应当无效');
    expect(result.errors.map((error) => error.type)).toEqual(['unknownField', 'invalidField']);
  });
});

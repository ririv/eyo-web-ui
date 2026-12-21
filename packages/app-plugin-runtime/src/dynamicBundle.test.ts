import { describe, expect, it } from 'vitest';
import { DynamicPluginRegistry } from './dynamicRegistry';
import {
  createDynamicClientPluginBundle,
  parseDynamicClientPluginBundle,
  parseDynamicClientPluginBundleJson,
  stringifyDynamicClientPluginBundle,
} from './dynamicBundle';

function createPackage() {
  const registry = new DynamicPluginRegistry(() => 'ocean-background');
  return registry.define({
    ownerThreadId: 'thread-1',
    plugin: { type: 'new', prefix: 'ocean' },
    name: { en: 'Ocean background', zh: '海洋背景' },
    purpose: { en: 'Show an ocean background', zh: '显示海洋背景' },
    appearance: { type: 'emoji', value: '🌊' },
    capabilities: ['uiSlots'],
    code: { type: 'client', client: 'return { apply() {} }' },
    assets: [
      {
        path: './assets/background.svg',
        mediaType: 'image/svg+xml',
        encoding: 'utf8',
        content: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      },
    ],
  });
}

describe('动态 Client 插件可移植包', () => {
  it('使用 Agent Plugins 1.0 manifest 往返入口和资源', () => {
    const pkg = createPackage();
    const bundle = createDynamicClientPluginBundle(pkg);
    expect(bundle.manifest).toMatchObject({
      $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
      name: 'ocean-background',
      extensions: {
        'io.github.ririv.app.runtime': { runtime: 'dynamic', client: './client/index.js' },
      },
    });

    expect(parseDynamicClientPluginBundleJson(stringifyDynamicClientPluginBundle(pkg))).toEqual({
      name: pkg.name,
      purpose: pkg.purpose,
      appearance: pkg.appearance,
      capabilities: pkg.capabilities,
      code: pkg.code,
      assets: pkg.assets,
    });
  });

  it('拒绝逃逸 assets 目录和非 app-ui 入口', () => {
    const pkg = createPackage();
    expect(() =>
      new DynamicPluginRegistry(() => 'bad-asset').define({
        ownerThreadId: 'thread-1',
        plugin: { type: 'new', prefix: 'bad' },
        name: pkg.name,
        purpose: pkg.purpose,
        appearance: pkg.appearance,
        capabilities: pkg.capabilities,
        code: pkg.code,
        assets: [{ ...pkg.assets[0]!, path: '../secret.svg' }],
      }),
    ).toThrow('资源路径无效');

    const bundle = structuredClone(createDynamicClientPluginBundle(pkg));
    const extension = bundle.manifest.extensions?.['io.github.ririv.app.runtime'] as Record<
      string,
      unknown
    >;
    extension.runtime = 'node';
    expect(() => parseDynamicClientPluginBundle(bundle)).toThrow(
      '必须声明 Eyo dynamic 运行时',
    );
  });
});

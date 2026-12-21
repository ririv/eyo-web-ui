import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createActivatableNodePluginSource,
  loadNodePluginPackage,
  NodePluginHost,
  NodePluginRuntime,
} from './index';

const schema = 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json';

async function writePluginPackage(
  rootPath: string,
  moduleSource: string,
  entry = './dist/index.mjs',
): Promise<void> {
  await mkdir(path.join(rootPath, 'dist'), { recursive: true });
  await writeFile(
    path.join(rootPath, 'plugin.json'),
    JSON.stringify({
      $schema: schema,
      name: 'dynamic-plugin',
      version: '1.0.0',
      extensions: {
        'io.github.ririv.app.runtime': { runtime: 'node', entry },
      },
    }),
  );
  await writeFile(path.join(rootPath, 'dist', 'index.mjs'), moduleSource);
}

describe('NodePluginHost', () => {
  it('加载 Agent 动态写入的插件并运行时启停和重载', async () => {
    const rootPath = await mkdtemp(path.join(tmpdir(), 'app-plugin-'));
    const marker = '__pluginHostTest';
    try {
      await writePluginPackage(
        rootPath,
        `export function activate() {
          globalThis.${marker} = "v1-active";
          return () => { globalThis.${marker} = "v1-inactive"; };
        }`,
      );
      const packageResult = await loadNodePluginPackage(rootPath);
      expect(packageResult.type).toBe('ready');
      if (packageResult.type !== 'ready') throw new Error('插件包应当可加载');

      const runtime = new NodePluginRuntime();
      await runtime.install(createActivatableNodePluginSource(packageResult.package));
      expect((globalThis as Record<string, unknown>)[marker]).toBe('v1-active');
      await runtime.uninstall(packageResult.package.name);
      expect((globalThis as Record<string, unknown>)[marker]).toBe('v1-inactive');

      await writeFile(
        packageResult.package.entryPath,
        `export function activate() {
          globalThis.${marker} = "v2-active";
          return () => { globalThis.${marker} = "v2-inactive"; };
        }`,
      );
      await runtime.install(createActivatableNodePluginSource(packageResult.package));
      expect((globalThis as Record<string, unknown>)[marker]).toBe('v2-active');
      await runtime.dispose();
      expect((globalThis as Record<string, unknown>)[marker]).toBe('v2-inactive');
    } finally {
      delete (globalThis as Record<string, unknown>)[marker];
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it('拒绝通过符号链接逃逸插件根目录的入口', async () => {
    const parentPath = await mkdtemp(path.join(tmpdir(), 'app-plugin-path-'));
    const rootPath = path.join(parentPath, 'plugin');
    const outsidePath = path.join(parentPath, 'outside.mjs');
    try {
      await mkdir(rootPath);
      await writePluginPackage(rootPath, 'export function activate() {}', './entry.mjs');
      await writeFile(outsidePath, 'export function activate() {}');
      await symlink(outsidePath, path.join(rootPath, 'entry.mjs'));

      const result = await loadNodePluginPackage(rootPath);
      expect(result.type).toBe('invalid');
      if (result.type !== 'invalid') throw new Error('插件包应当被拒绝');
      expect(result.error.type).toBe('pathOutsidePluginRoot');
    } finally {
      await rm(parentPath, { recursive: true, force: true });
    }
  });

  it('将不符合 应用插件模块契约的插件置为失败状态', async () => {
    const rootPath = await mkdtemp(path.join(tmpdir(), 'app-plugin-contract-'));
    try {
      await writePluginPackage(rootPath, 'export const value = 1;');
      const packageResult = await loadNodePluginPackage(rootPath);
      if (packageResult.type !== 'ready') throw new Error('插件包应当可加载');
      const runtime = new NodePluginRuntime();

      await expect(
        runtime.install(createActivatableNodePluginSource(packageResult.package)),
      ).rejects.toThrow('必须导出 activate(context) 函数');
      expect(runtime.getState(packageResult.package.name).type).toBe('failed');
      await runtime.dispose();
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it('要求动态插件显式提供卸载行为', async () => {
    const rootPath = await mkdtemp(path.join(tmpdir(), 'app-plugin-dispose-'));
    try {
      await writePluginPackage(rootPath, 'export function activate() {}');
      const packageResult = await loadNodePluginPackage(rootPath);
      if (packageResult.type !== 'ready') throw new Error('插件包应当可加载');
      const runtime = new NodePluginRuntime();

      await expect(
        runtime.install(createActivatableNodePluginSource(packageResult.package)),
      ).rejects.toThrow('必须返回清理函数');
      expect(runtime.getState(packageResult.package.name).type).toBe('failed');
      await runtime.dispose();
    } finally {
      await rm(rootPath, { recursive: true, force: true });
    }
  });

  it('通过 Host 门面从目录直接启停插件', async () => {
    const rootPath = await mkdtemp(path.join(tmpdir(), 'app-plugin-host-'));
    const marker = '__pluginHostFacadeTest';
    try {
      await writePluginPackage(
        rootPath,
        `export function activate() {
          globalThis.${marker} = true;
          return () => { globalThis.${marker} = false; };
        }`,
      );
      const host = new NodePluginHost();
      const result = await host.enable(rootPath);
      expect(result.type).toBe('ready');
      expect(host.getState('dynamic-plugin').type).toBe('active');
      expect((globalThis as Record<string, unknown>)[marker]).toBe(true);
      await host.disable('dynamic-plugin');
      expect((globalThis as Record<string, unknown>)[marker]).toBe(false);
      await host.dispose();
    } finally {
      delete (globalThis as Record<string, unknown>)[marker];
      await rm(rootPath, { recursive: true, force: true });
    }
  });
});

import { describe, expect, it } from 'vitest';
import {
  DynamicPluginRegistry,
  type DynamicPluginCode,
  type DynamicPluginRegistrySnapshot,
  type DynamicPluginRegistryStorage,
} from '@ririv/app-plugin-runtime';
import { createDynamicPluginRegistryHost } from './dynamicPluginRegistryHost';

function runningSnapshot(code: DynamicPluginCode): DynamicPluginRegistrySnapshot {
  const source = new DynamicPluginRegistry(() => 'pet-live');
  const pkg = source.define({
    ownerThreadId: 'thread-1',
    plugin: { type: 'new', prefix: 'pet' },
    name: { en: 'Pet', zh: '宠物' },
    purpose: { en: 'A pet', zh: '一个宠物' },
    appearance: { type: 'emoji', value: '🐋' },
    capabilities: ['uiSlots'],
    code,
  });
  source.markRunning('thread-1', pkg.pluginId, pkg.packageId);
  return source.snapshot();
}

function memoryStorage(initial: DynamicPluginRegistrySnapshot | null): {
  storage: DynamicPluginRegistryStorage;
  read(): DynamicPluginRegistrySnapshot | null;
} {
  let value = structuredClone(initial);
  return {
    storage: {
      async read() {
        return structuredClone(value);
      },
      async replace(next) {
        value = structuredClone(next);
      },
    },
    read: () => structuredClone(value),
  };
}

describe('DynamicPluginRegistryHost', () => {
  it('从 IndexedDB 恢复并重新运行 Client 插件', async () => {
    const persisted = memoryStorage(runningSnapshot({ type: 'client', client: 'return {};' }));
    const registry = new DynamicPluginRegistry();
    const runCalls: string[][] = [];
    const host = createDynamicPluginRegistryHost({
      registry,
      runner: {
        async run(threadId, pluginId, packageId, mode) {
          runCalls.push([threadId, pluginId, packageId, mode]);
          registry.markRunning(threadId, pluginId, packageId);
          await registry.flush();
        },
      },
      storage: persisted.storage,
      waitUntilRuntimeReady: async () => undefined,
    });

    await host.start();
    await host.ready();

    expect(runCalls).toEqual([['thread-1', 'pet-live', 'pet-live@1', 'run']]);
    expect(registry.getOwned('thread-1', 'pet-live').state).toEqual({
      type: 'running',
      currentPackageId: 'pet-live@1',
      latestPackageId: 'pet-live@1',
    });
    expect(persisted.read()?.records[0]?.state.type).toBe('running');
  });

  it('不会自动运行持久化为 stopped 的插件', async () => {
    const snapshot = runningSnapshot({ type: 'client', client: 'return {};' });
    const persisted = memoryStorage({
      ...snapshot,
      records: snapshot.records.map((record) => ({
        ...record,
        state: { type: 'stopped' as const, lastPackageId: record.packages[0]?.packageId ?? null },
      })),
    });
    const registry = new DynamicPluginRegistry();
    const runCalls: string[] = [];
    const host = createDynamicPluginRegistryHost({
      registry,
      runner: {
        async run() {
          runCalls.push('run');
        },
      },
      storage: persisted.storage,
      waitUntilRuntimeReady: async () => undefined,
    });

    await host.start();

    expect(runCalls).toEqual([]);
    expect(registry.getOwned('thread-1', 'pet-live').state.type).toBe('stopped');
  });

  it('IndexedDB 为空时使用空注册表', async () => {
    const persisted = memoryStorage(null);
    const registry = new DynamicPluginRegistry();
    const host = createDynamicPluginRegistryHost({
      registry,
      runner: {
        async run(threadId, pluginId, packageId) {
          registry.markRunning(threadId, pluginId, packageId);
          await registry.flush();
        },
      },
      storage: persisted.storage,
      waitUntilRuntimeReady: async () => undefined,
    });

    await host.start();

    expect(persisted.read()).toEqual({
      format: 'app.dynamic-plugin-registry',
      version: 2,
      records: [],
    });
  });
});

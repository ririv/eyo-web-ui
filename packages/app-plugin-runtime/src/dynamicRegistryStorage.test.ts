import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DynamicPluginRegistry } from './dynamicRegistry';
import { createIndexedDbDynamicPluginRegistryStorage } from './dynamicRegistryStorage';

describe('IndexedDbDynamicPluginRegistryStorage', () => {
  beforeEach(() => vi.stubGlobal('indexedDB', new IDBFactory()));

  it('跨实例保存完整注册表快照', async () => {
    const registry = new DynamicPluginRegistry(() => 'pet-live');
    const pkg = registry.define({
      ownerThreadId: 'thread-1',
      plugin: { type: 'new', prefix: 'pet' },
      name: { en: 'Pet', zh: '宠物' },
      purpose: { en: 'A pet', zh: '一个宠物' },
      appearance: { type: 'emoji', value: '🐋' },
      capabilities: ['uiSlots'],
      code: { type: 'client', client: 'return {};' },
    });
    registry.markRunning('thread-1', pkg.pluginId, pkg.packageId);

    await createIndexedDbDynamicPluginRegistryStorage().replace(registry.snapshot());

    expect(await createIndexedDbDynamicPluginRegistryStorage().read()).toEqual(registry.snapshot());
  });

  it('首次读取不存在的快照时返回 null', async () => {
    expect(await createIndexedDbDynamicPluginRegistryStorage().read()).toBeNull();
  });
});

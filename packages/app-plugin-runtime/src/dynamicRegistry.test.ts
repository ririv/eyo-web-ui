import { describe, expect, it } from 'vitest';
import { DynamicPluginRegistry } from './dynamicRegistry';

function define(registry: DynamicPluginRegistry) {
  return registry.define({
    ownerThreadId: 'thread-1',
    plugin: { type: 'new', prefix: 'pet' },
    name: { en: 'Pet', zh: '宠物' },
    purpose: { en: 'A pet', zh: '一个宠物' },
    appearance: { type: 'emoji', value: '🐋' },
    capabilities: ['uiSlots'],
    code: { type: 'client', client: 'return { apply() {} };' },
  });
}

describe('DynamicPluginRegistry Host 快照', () => {
  it('页面重建时保留定义并将运行态显式恢复为已停止', () => {
    const source = new DynamicPluginRegistry(() => 'pet-live');
    const pkg = define(source);
    source.markRunning('thread-1', pkg.pluginId, pkg.packageId);

    const restored = new DynamicPluginRegistry();
    restored.restore(source.snapshot());

    expect(restored.getOwned('thread-1', pkg.pluginId)).toMatchObject({
      pluginId: 'pet-live',
      packageIds: ['pet-live@1'],
      state: { type: 'stopped', lastPackageId: 'pet-live@1' },
    });
    expect(restored.getOwnedPackage('thread-1', pkg.pluginId, pkg.packageId).code).toEqual({
      type: 'client',
      client: 'return { apply() {} };',
    });
  });

  it('flush 等待 Host 完整接收最新快照', async () => {
    const registry = new DynamicPluginRegistry(() => 'pet-hosted');
    const received: number[] = [];
    registry.subscribe(async (snapshot) => {
      await Promise.resolve();
      received.push(snapshot.records.length);
    });

    define(registry);
    await registry.flush();

    expect(received).toEqual([1]);
  });
});

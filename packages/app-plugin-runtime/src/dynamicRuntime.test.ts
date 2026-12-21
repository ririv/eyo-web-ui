import { describe, expect, it } from 'vitest';
import { createThemeRuntime } from '@ririv/theme-runtime';
import { evaluateDynamicClientPlugin, validateDynamicClientPlugin } from './dynamicEvaluator';
import { DynamicPluginRegistry } from './dynamicRegistry';
import { createDynamicClientPluginRunner } from './dynamicRunner';
import { AppPluginRuntime } from './runtime';
import { UiSlot, type AppPluginCapability } from './types';

const source = `
return {
  apply(ctx) {
    ctx.uiSlots.register(ctx, {
      name: api.UiSlot.ShellBackground,
      id: api.pluginId + ".pet",
      renderer: { mount() {} },
    })
  },
}
`;

function createRuntime(): AppPluginRuntime {
  return new AppPluginRuntime(
    createThemeRuntime({
      tokens: [
        {
          variable: '--color-bg-primary',
          description: '应用主背景色。',
          valueType: 'color',
          defaults: { light: '#ffffff', dark: '#121212' },
        },
      ],
      themeIds: ['theme-test.warm'],
    }),
  );
}

function definePackage(
  registry: DynamicPluginRegistry,
  sourceCode = source,
  capabilities: readonly AppPluginCapability[] = ['uiSlots'],
) {
  return registry.define({
    ownerThreadId: 'thread-1',
    plugin: { type: 'new', prefix: 'pet' },
    name: { en: 'Pet', zh: '宠物' },
    purpose: { en: 'Show a pet', zh: '显示宠物' },
    appearance: { type: 'emoji', value: '🐋' },
    capabilities,
    code: { type: 'client', client: sourceCode },
  });
}

describe('DynamicClientPluginRunner', () => {
  it('卸载动态插件时同时移除背景 Slot 和主题', async () => {
    const registry = new DynamicPluginRegistry(() => 'theme-test');
    const runtime = createRuntime();
    const runner = createDynamicClientPluginRunner({
      runtime,
      registry,
      evaluate: evaluateDynamicClientPlugin,
    });
    await runtime.ready();

    const pkg = definePackage(
      registry,
      `
return {
  apply(ctx) {
    ctx.uiSlots.register(ctx, {
      name: api.UiSlot.ShellBackground,
      id: api.pluginId + ".background",
      renderer: { mount() {} },
    })
    ctx.theme.registerTheme(ctx, {
      id: api.pluginId + ".warm",
      name: { en: "Warm", zh: "暖色" },
      tokens: { light: { "--color-bg-primary": "#fef3c7" } },
    })
  },
}
`,
      ['uiSlots', 'theme'],
    );

    await runner.run('thread-1', pkg.pluginId, pkg.packageId, 'run');
    expect(runtime.uiSlots.list(UiSlot.ShellBackground).map((entry) => entry.id)).toEqual([
      'theme-test.background',
    ]);
    expect(runtime.theme.getSnapshot().tokens['--color-bg-primary']).toBe('#fef3c7');

    await runner.stop('thread-1', pkg.pluginId);
    expect(runtime.uiSlots.list(UiSlot.ShellBackground)).toEqual([]);
    expect(runtime.theme.getSnapshot().tokens['--color-bg-primary']).toBe('#ffffff');
    await runtime.dispose();
  });

  it('运行并停止模型定义的 Client 插件', async () => {
    const registry = new DynamicPluginRegistry(() => 'pet-test');
    const runtime = createRuntime();
    const runner = createDynamicClientPluginRunner({
      runtime,
      registry,
      evaluate: evaluateDynamicClientPlugin,
    });
    await runtime.ready();

    const pkg = definePackage(registry);
    await runner.run('thread-1', pkg.pluginId, pkg.packageId, 'run');

    expect(runtime.uiSlots.list(UiSlot.ShellBackground).map((entry) => entry.id)).toEqual([
      'pet-test.pet',
    ]);
    expect(registry.getOwned('thread-1', pkg.pluginId).state).toMatchObject({
      type: 'running',
      currentPackageId: pkg.packageId,
    });

    await runner.stop('thread-1', pkg.pluginId);
    expect(runtime.uiSlots.list(UiSlot.ShellBackground)).toEqual([]);
    expect(registry.getOwned('thread-1', pkg.pluginId).state).toEqual({
      type: 'stopped',
      lastPackageId: pkg.packageId,
    });
    await runtime.dispose();
  });

  it('更新失败时恢复旧 Package', async () => {
    const registry = new DynamicPluginRegistry(() => 'pet-test');
    const runtime = createRuntime();
    const runner = createDynamicClientPluginRunner({
      runtime,
      registry,
      evaluate: evaluateDynamicClientPlugin,
    });
    await runtime.ready();

    const first = definePackage(registry);
    await runner.run('thread-1', first.pluginId, first.packageId, 'run');
    const second = registry.define({
      ownerThreadId: 'thread-1',
      plugin: { type: 'existing', pluginId: first.pluginId },
      name: first.name,
      purpose: first.purpose,
      appearance: first.appearance,
      capabilities: first.capabilities,
      code: { type: 'client', client: `return { apply() { throw new Error("更新失败") } }` },
    });

    await expect(
      runner.run('thread-1', second.pluginId, second.packageId, 'update'),
    ).rejects.toThrow('更新失败');
    expect(runtime.uiSlots.list(UiSlot.ShellBackground).map((entry) => entry.id)).toEqual([
      'pet-test.pet',
    ]);
    expect(registry.getOwned('thread-1', first.pluginId).state).toMatchObject({
      type: 'failed',
      currentPackageId: first.packageId,
      targetPackageId: second.packageId,
    });
    await runtime.dispose();
  });

  it('拒绝跨会话读取和运行 Package', () => {
    const registry = new DynamicPluginRegistry(() => 'pet-test');
    const pkg = definePackage(registry);
    expect(() => registry.getOwnedPackage('thread-2', pkg.pluginId, pkg.packageId)).toThrow(
      '不属于当前会话',
    );
  });

  it('等待审批期间拒绝定义新 Package，并且不产生部分写入', () => {
    const registry = new DynamicPluginRegistry(() => 'pet-test');
    const first = definePackage(registry);
    registry.markAwaitingApproval('thread-1', first.pluginId, first.packageId);

    expect(() =>
      registry.define({
        ownerThreadId: 'thread-1',
        plugin: { type: 'existing', pluginId: first.pluginId },
        name: first.name,
        purpose: first.purpose,
        appearance: first.appearance,
        capabilities: first.capabilities,
        code: { type: 'client', client: source },
      }),
    ).toThrow('正在等待审批');
    expect(registry.getOwned('thread-1', first.pluginId).packageIds).toEqual([first.packageId]);

    registry.cancelAwaitingApproval('thread-1', first.pluginId, first.packageId);
    expect(registry.getOwned('thread-1', first.pluginId).state).toEqual({
      type: 'defined',
      targetPackageId: first.packageId,
    });
  });

  it('在 define 阶段检查 JavaScript 语法和运行时模块契约', () => {
    expect(() => validateDynamicClientPlugin('return {')).toThrow();

    const registry = new DynamicPluginRegistry(() => 'pet-test');
    const pkg = definePackage(registry, 'return { value: 1 }');
    expect(() => evaluateDynamicClientPlugin(pkg)).toThrow('必须返回带有 apply(ctx) 函数的对象');
  });

  it('模块求值失败时保留旧 Package 并退出等待审批状态', async () => {
    const registry = new DynamicPluginRegistry(() => 'pet-test');
    const runtime = createRuntime();
    const runner = createDynamicClientPluginRunner({
      runtime,
      registry,
      evaluate: evaluateDynamicClientPlugin,
    });
    await runtime.ready();

    const first = definePackage(registry);
    await runner.run('thread-1', first.pluginId, first.packageId, 'run');
    const second = registry.define({
      ownerThreadId: 'thread-1',
      plugin: { type: 'existing', pluginId: first.pluginId },
      name: first.name,
      purpose: first.purpose,
      appearance: first.appearance,
      capabilities: first.capabilities,
      code: { type: 'client', client: `throw new Error("模块求值失败")` },
    });
    registry.markAwaitingApproval('thread-1', second.pluginId, second.packageId);

    await expect(
      runner.run('thread-1', second.pluginId, second.packageId, 'update'),
    ).rejects.toThrow('模块求值失败');
    expect(runtime.uiSlots.list(UiSlot.ShellBackground).map((entry) => entry.id)).toEqual([
      'pet-test.pet',
    ]);
    expect(registry.getOwned('thread-1', first.pluginId).state).toMatchObject({
      type: 'failed',
      currentPackageId: first.packageId,
      targetPackageId: second.packageId,
    });
    await runtime.dispose();
  });
});

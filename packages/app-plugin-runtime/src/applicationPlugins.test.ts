import { afterEach, describe, expect, it, vi } from 'vitest';
import { createThemeRuntime } from '@ririv/theme-runtime';
import { AppPluginRuntime } from './runtime';
import {
  createApplicationPluginManager,
  type ApplicationPluginSnapshot,
} from './applicationPlugins';
import { createModuleApplicationPlugin, type BundledApplicationPlugin } from './applicationPackage';
import { AppPluginServiceKey, UiSlot } from './types';

const runtimes: AppPluginRuntime[] = [];
afterEach(async () => {
  for (const runtime of runtimes.splice(0)) await runtime.dispose();
});

async function setup(
  initial: unknown = null,
  bundled: readonly BundledApplicationPlugin[] = [],
  providers?: Parameters<typeof createApplicationPluginManager>[0]['providers'],
) {
  const runtime = new AppPluginRuntime(
    createThemeRuntime(),
  );
  runtimes.push(runtime);
  await runtime.ready();
  let persisted: unknown = structuredClone(initial);
  let writeFailure = false;
  const manager = createApplicationPluginManager({
    runtime,
    bundled,
    providers,
    storage: {
      async read() {
        return structuredClone(persisted);
      },
      async replace(next) {
        if (writeFailure) throw new Error('写入失败');
        persisted = structuredClone(next);
      },
    },
  });
  return {
    runtime,
    manager,
    persisted: () => persisted as ApplicationPluginSnapshot,
    failWrites: () => {
      writeFailure = true;
    },
  };
}

function modulePackage(
  id: string,
  defaultActivation: 'enabled' | 'disabled' = 'enabled',
  capabilities: readonly ('theme' | 'uiSlots')[] = ['uiSlots'],
) {
  const load = vi.fn();
  const configurations: unknown[] = [];
  const dispose = vi.fn();
  const registration: BundledApplicationPlugin = {
    defaultActivation,
    package: createModuleApplicationPlugin({
      type: 'package',
      manifest: {
        id,
        version: '1.0.0',
        capabilities,
        name: { en: id, zh: id },
        description: { en: 'Module', zh: '模块' },
        icon: { mount() {} },
        configuration: {
          fields: [
            {
              type: 'boolean',
              key: 'labels',
              label: { en: 'Labels', zh: '标签' },
              description: { en: '', zh: '' },
              defaultValue: true,
            },
          ],
        },
      },
      async load() {
        load();
        return {
          apply(context: import('@deepseek-ai/cordis').Context) {
            configurations.push(context.appPluginConfiguration);
            context.uiSlots.register(context, {
              name: UiSlot.ShellBackground,
              id,
              renderer: { mount() {} },
            });
            return dispose;
          },
        };
      },
      adapt: (module) => module,
    }),
  };
  return { registration, load, configurations, dispose };
}

describe('内置应用插件偏好', () => {
  it('应用目录移除内置包后忽略其旧偏好，但不再加载或写回该包', async () => {
    const removed = modulePackage('retired');
    const retained = modulePackage('retained');
    const first = await setup(null, [removed.registration, retained.registration]);
    await first.manager.start();
    await first.manager.setEnabled('retained', false);
    const restored = await setup(first.persisted(), [retained.registration]);
    await restored.manager.start();
    expect(restored.manager.list().map((plugin) => plugin.manifest.id)).toEqual(['retained']);
    expect(removed.load).toHaveBeenCalledOnce();
    await restored.manager.setEnabled('retained', true);
    expect(restored.persisted().records).toHaveLength(1);
  });

  it('按需加载内置模块并恢复启用意图和配置', async () => {
    const bundled = modulePackage('bundled.pet', 'disabled');
    const first = await setup(null, [bundled.registration]);
    await first.manager.start();
    expect(bundled.load).not.toHaveBeenCalled();
    await first.manager.setEnabled('bundled.pet', true);
    await first.manager.configure('bundled.pet', 'labels', false);
    expect(first.persisted().records).toEqual([
      { id: 'bundled.pet', activation: 'enabled', configuration: { labels: false } },
    ]);
    await first.runtime.dispose();
    const restored = await setup(first.persisted(), [bundled.registration]);
    await restored.manager.start();
    expect(restored.manager.list()[0]).toMatchObject({
      activation: 'enabled',
      configuration: { labels: false },
    });
    expect(restored.runtime.uiSlots.list(UiSlot.ShellBackground)).toHaveLength(1);
    await restored.manager.setEnabled('bundled.pet', false);
    expect(restored.runtime.uiSlots.list(UiSlot.ShellBackground)).toHaveLength(0);
  });

  it('内置包的配置写入失败同样恢复旧运行入口和配置', async () => {
    const bundled = modulePackage('bundled.pet');
    const { manager, runtime, failWrites } = await setup(null, [bundled.registration]);
    await manager.start();
    failWrites();
    await expect(manager.configure('bundled.pet', 'labels', false)).rejects.toThrow('写入失败');
    expect(manager.list()[0]).toMatchObject({
      configuration: { labels: true },
      state: { type: 'active' },
    });
    expect(bundled.configurations.at(-1)).toEqual({ labels: true });
    expect(runtime.uiSlots.list(UiSlot.ShellBackground)).toHaveLength(1);
  });

  it('主题预热只加载对应能力，随后启动不重复激活且单包失败不阻塞其它包', async () => {
    const theme = modulePackage('theme', 'enabled', ['theme']);
    const panel = modulePackage('panel');
    const broken = modulePackage('broken');
    const { manager } = await setup(null, [
      theme.registration,
      panel.registration,
      {
        ...broken.registration,
        package: {
          ...broken.registration.package,
          async load() {
            throw new Error('模块损坏');
          },
        },
      },
    ]);
    await manager.prepareCapability('theme');
    expect(theme.load).toHaveBeenCalledOnce();
    expect(panel.load).not.toHaveBeenCalled();
    await manager.start();
    expect(theme.load).toHaveBeenCalledOnce();
    expect(panel.load).toHaveBeenCalledOnce();
    expect(manager.getState().type).toBe('ready');
    expect(manager.list().find((plugin) => plugin.manifest.id === 'broken')).toMatchObject({
      activation: 'enabled',
      state: { type: 'failed' },
    });
  });

  it('不认识的内置插件偏好不会注册一个新模块', async () => {
    const { manager } = await setup({
      format: 'infinity.builtin-plugin-preferences',
      version: 1,
      records: [{ id: 'external', activation: 'enabled', configuration: {} }],
    });
    await manager.start();
    expect(manager.list()).toEqual([]);
  });
});

describe('内置应用插件的服务依赖', () => {
  const service = AppPluginServiceKey.FilePreview;
  const bindings = { [service]: 'preview' };

  function servicePlugins(activation: 'enabled' | 'disabled' = 'disabled') {
    const activationOrder: string[] = [];
    const provider = modulePackage('preview', 'disabled').registration;
    const consumer = modulePackage('browser', activation).registration;
    const bundled: BundledApplicationPlugin[] = [
      {
        ...consumer,
        package: {
          manifest: { ...consumer.package.manifest, requires: [service] },
          async load() {
            const { apply } = await consumer.package.load();
            return { apply(context) {
              expect(context[service].id).toBe('preview');
              activationOrder.push('browser');
              return apply(context);
            } };
          },
        },
      },
      {
        ...provider,
        package: {
          manifest: { ...provider.package.manifest, capabilities: ['appContributions'], provides: [service] },
          async load() {
            return { apply(context) {
              activationOrder.push('preview');
              context.appContributions.register(context, {
                type: 'preview', id: 'preview', service, renderer: { mount() {} },
              });
            } };
          },
        },
      },
    ];
    return { bundled, activationOrder };
  }

  it('先启用提供方并一起保存，仍有使用方时不能停用', async () => {
    const { bundled, activationOrder } = servicePlugins();
    const { manager, persisted, runtime } = await setup(null, bundled, bindings);
    await manager.start();
    expect(manager.list()[0]?.requirements).toEqual([{ service, providerName: { en: 'preview', zh: 'preview' } }]);
    await manager.setEnabled('browser', true);
    expect(activationOrder).toEqual(['preview', 'browser']);
    expect(persisted().records.map(({ id, activation }) => [id, activation]))
      .toEqual([['browser', 'enabled'], ['preview', 'enabled']]);
    expect(manager.list()[1]?.requiredBy).toEqual([{ en: 'browser', zh: 'browser' }]);
    await expect(manager.setEnabled('preview', false)).rejects.toThrow('正被其他已启用的插件使用');
    await manager.setEnabled('browser', false);
    expect(runtime.contributions.getPreview(service)).toBeDefined();
    await manager.setEnabled('preview', false);
    expect(runtime.contributions.getPreview(service)).toBeUndefined();
  });

  it('启动恢复时先激活预览，保存失败时回滚自动启用的提供方', async () => {
    const { bundled, activationOrder } = servicePlugins('enabled');
    const restored = await setup(null, bundled, bindings);
    await restored.manager.start();
    expect(activationOrder).toEqual(['preview', 'browser']);
    expect(restored.manager.list().map((item) => item.state.type)).toEqual(['active', 'active']);

    const fresh = await setup(null, servicePlugins().bundled, bindings);
    await fresh.manager.start();
    fresh.failWrites();
    await expect(fresh.manager.setEnabled('browser', true)).rejects.toThrow('写入失败');
    expect(fresh.runtime.contributions.getPreview(service)).toBeUndefined();
    expect(fresh.manager.list().map((item) => item.activation)).toEqual(['disabled', 'disabled']);
  });

  it('提供方未实际注册能力时，不执行使用方且报告失败', async () => {
    const { bundled, activationOrder } = servicePlugins('enabled');
    const provider = bundled[1]!;
    bundled[1] = { ...provider, package: { ...provider.package, async load() { return { apply() {} }; } } };
    const { manager } = await setup(null, bundled, bindings);
    await manager.start();
    expect(activationOrder).toEqual([]);
    expect(manager.list().map((item) => item.state.type)).toEqual(['failed', 'failed']);
  });

  it('先挂载使用方，底层服务就绪后才运行应用代码', async () => {
    const { bundled, activationOrder } = servicePlugins('enabled');
    const [consumer, provider] = bundled;
    const loaded = vi.fn();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    bundled[0] = { ...consumer!, package: { ...consumer!.package, async load() {
      loaded();
      return consumer!.package.load();
    } } };
    bundled[1] = { ...provider!, package: { ...provider!.package, async load() {
      await gate;
      return provider!.package.load();
    } } };
    const { manager, runtime } = await setup(null, bundled, bindings);
    const seen: (string | undefined)[] = [];
    const unsubscribe = runtime.contributions.subscribe(() => {
      seen.push(runtime.contributions.getPreview(service)?.id);
    });
    const started = manager.start();
    try {
      await vi.waitFor(() => expect(loaded).toHaveBeenCalledOnce());
      expect(activationOrder).toEqual([]);
      expect(runtime.contributions.getPreview(service)).toBeUndefined();
    } finally {
      release();
      await started;
    }
    expect(activationOrder).toEqual(['preview', 'browser']);
    expect(seen.at(-1)).toBe('preview');
    await manager.setEnabled('browser', false);
    await manager.setEnabled('preview', false);
    expect(seen.at(-1)).toBeUndefined();
    unsubscribe();
  });
});

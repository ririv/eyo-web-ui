import { describe, expect, it } from 'vitest';
import { createThemeRuntime } from '@ririv/theme-runtime';
import { AppPluginRuntime } from './runtime';
import type { AppPluginDefinition, AppPluginPackageSource, UiIcon, UiRenderer } from './types';
import { UiSlot } from './types';
import { createModuleApplicationPlugin } from './applicationPackage';

const PlaceholderIcon: UiIcon = { mount() {} };
const PlaceholderRenderer: UiRenderer = { mount() {} };

function createRuntime(): AppPluginRuntime {
  return new AppPluginRuntime(
    createThemeRuntime(),
  );
}

function createBackgroundPlugin(id: string): AppPluginDefinition {
  return {
    id,
    version: '1.0.0',
    capabilities: ['uiSlots'],
    name: { en: id, zh: id },
    description: { en: id, zh: id },
    icon: PlaceholderIcon,
    apply(context) {
      context.uiSlots.register(context, {
        name: UiSlot.ShellBackground,
        id: 'background',
        renderer: PlaceholderRenderer,
      });
    },
  };
}

function createPanelPlugin(
  id: string,
  panelId: string,
  slotEntryId = panelId,
): AppPluginDefinition {
  return {
    id,
    version: '1.0.0',
    capabilities: ['uiSlots', 'appContributions'],
    name: { en: 'Panel', zh: '面板' },
    description: { en: 'Test panel', zh: '测试面板' },
    icon: PlaceholderIcon,
    apply(context) {
      context.uiSlots.register(context, {
        name: UiSlot.RightPanelContent,
        id: slotEntryId,
        renderer: PlaceholderRenderer,
      });
      context.appContributions.register(context, {
        type: 'rightPanel',
        id: panelId,
        title: { en: 'Panel', zh: '面板' },
        icon: PlaceholderIcon,
        content: {
          name: UiSlot.RightPanelContent,
          entryId: slotEntryId,
        },
        allowMultiple: false,
      });
    },
  };
}

describe('AppPluginRuntime', () => {
  it('列表 Slot 使用稳定插件身份排序，并在插件重启后保留位置', async () => {
    const runtime = new AppPluginRuntime(
      createThemeRuntime(),
      {
        [UiSlot.ShellBackground]: [
          { pluginId: 'test.second', entryId: 'background' },
          { pluginId: 'test.first', entryId: 'background' },
        ],
      },
    );
    await runtime.ready();
    await runtime.install(createBackgroundPlugin('test.first'));
    await runtime.install(createBackgroundPlugin('test.second'));

    expect(
      runtime.uiSlots.listEntries(UiSlot.ShellBackground).map(({ reference }) => reference.pluginId),
    ).toEqual(['test.second', 'test.first']);

    runtime.uiSlots.moveListEntry({
      name: UiSlot.ShellBackground,
      entry: { pluginId: 'test.first', entryId: 'background' },
      toIndex: 0,
    });
    expect(
      runtime.uiSlots.listEntries(UiSlot.ShellBackground).map(({ reference }) => reference.pluginId),
    ).toEqual(['test.first', 'test.second']);

    await runtime.uninstall('test.first');
    await runtime.install(createBackgroundPlugin('test.first'));
    expect(
      runtime.uiSlots.listEntries(UiSlot.ShellBackground).map(({ reference }) => reference.pluginId),
    ).toEqual(['test.first', 'test.second']);
    await runtime.dispose();
  });

  it('卸载插件时移除属于该 Fiber 的界面贡献', async () => {
    const runtime = createRuntime();
    await runtime.ready();

    await runtime.install(createPanelPlugin('test.panel', 'test.panel.view'));
    expect(runtime.getState('test.panel')).toEqual({
      type: 'active',
      version: '1.0.0',
    });
    expect(runtime.contributions.getRightPanel('test.panel.view')?.id).toBe('test.panel.view');
    expect(runtime.uiSlots.get(UiSlot.RightPanelContent, 'test.panel.view')?.id).toBe(
      'test.panel.view',
    );

    await runtime.uninstall('test.panel');
    expect(runtime.getState('test.panel')).toEqual({ type: 'inactive' });
    expect(runtime.contributions.getRightPanel('test.panel.view')).toBeNull();
    expect(runtime.uiSlots.get(UiSlot.RightPanelContent, 'test.panel.view')).toBeNull();

    await runtime.install(createPanelPlugin('test.panel', 'test.panel.view'));
    expect(runtime.contributions.getRightPanel('test.panel.view')?.id).toBe('test.panel.view');

    await runtime.dispose();
  });

  it('原生 DOM 渲染器可以作为运行时贡献动态注册和卸载', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    const host = {} as HTMLElement;
    let mountedHost: HTMLElement | null = null;
    let mountedSignal: AbortSignal | null = null;
    let disposed = false;
    const renderer: UiRenderer = {
      mount(nextHost, _props, context) {
        mountedHost = nextHost;
        mountedSignal = context.signal;
        return () => {
          disposed = true;
        };
      },
    };
    const plugin: AppPluginDefinition = {
      id: 'test.dom-background',
      version: '1.0.0',
      capabilities: ['uiSlots'],
      name: { en: 'DOM background', zh: 'DOM 背景' },
      description: { en: 'Native DOM background', zh: '原生 DOM 背景' },
      icon: PlaceholderIcon,
      apply(context) {
        context.uiSlots.register(context, {
          name: UiSlot.ShellBackground,
          id: 'test.dom-background.view',
          renderer,
        });
      },
    };

    await runtime.install(plugin);
    const slotEntry = runtime.uiSlots.list(UiSlot.ShellBackground)[0];
    expect(slotEntry?.renderer).toBe(renderer);

    const abortController = new AbortController();
    const dispose = await slotEntry?.renderer.mount(
      host,
      {},
      {
        signal: abortController.signal,
      },
    );
    expect(mountedHost).toBe(host);
    expect(mountedSignal).toBe(abortController.signal);

    if (dispose) await dispose();
    expect(disposed).toBe(true);

    await runtime.uninstall(plugin.id);
    expect(runtime.uiSlots.list(UiSlot.ShellBackground)).toEqual([]);
    await runtime.dispose();
  });

  it('拒绝两个插件注册相同的贡献 ID', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    await runtime.install(createPanelPlugin('test.first', 'test.shared'));

    await expect(
      runtime.install(createPanelPlugin('test.second', 'test.shared', 'test.second.panel')),
    ).rejects.toThrow('应用贡献 ID 重复：test.shared');
    expect(runtime.contributions.getRightPanel('test.shared')?.id).toBe('test.shared');

    await runtime.dispose();
  });

  it('插件只能使用清单声明的宿主能力', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    const plugin = { ...createBackgroundPlugin('test.undeclared'), capabilities: ['appContributions'] as const };

    await expect(runtime.install(plugin)).rejects.toThrow('uiSlots');
    expect(runtime.getState(plugin.id).type).toBe('failed');

    await runtime.dispose();
  });

  it('拒绝同一个命名 Slot 注册重复条目', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    await runtime.install(createPanelPlugin('test.first', 'test.first.panel', 'test.shared'));

    await expect(
      runtime.install(createPanelPlugin('test.second', 'test.second.panel', 'test.shared')),
    ).rejects.toThrow('界面 Slot 条目重复：rightPanel.content:test.shared');
    expect(runtime.uiSlots.get(UiSlot.RightPanelContent, 'test.shared')?.id).toBe('test.shared');

    await runtime.dispose();
  });

  it('只在启用时加载插件包并通过显式适配器激活', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    let loadCount = 0;
    const source: AppPluginPackageSource<{ setup: AppPluginDefinition['apply'] }> = {
      type: 'package',
      manifest: {
        id: 'test.package',
        version: '1.0.0',
        capabilities: ['uiSlots', 'appContributions'],
        name: { en: 'Package', zh: '包' },
        description: { en: 'Package plugin', zh: '包插件' },
        icon: PlaceholderIcon,
      },
      async load() {
        loadCount += 1;
        return {
          setup(context) {
            context.uiSlots.register(context, {
              name: UiSlot.RightPanelContent,
              id: 'test.package.panel',
              renderer: PlaceholderRenderer,
            });
            context.appContributions.register(context, {
              type: 'rightPanel',
              id: 'test.package.panel',
              title: { en: 'Package', zh: '包' },
              icon: PlaceholderIcon,
              content: {
                name: UiSlot.RightPanelContent,
                entryId: 'test.package.panel',
              },
              allowMultiple: false,
            });
          },
        };
      },
      adapt(module) {
        return { apply: module.setup };
      },
    };

    expect(loadCount).toBe(0);
    await runtime.installPackage(createModuleApplicationPlugin(source), Object.freeze({}));
    expect(loadCount).toBe(1);
    expect(runtime.contributions.getRightPanel('test.package.panel')?.id).toBe(
      'test.package.panel',
    );

    await runtime.uninstall(source.manifest.id);
    expect(runtime.contributions.getRightPanel('test.package.panel')).toBeNull();

    await runtime.installPackage(createModuleApplicationPlugin(source), Object.freeze({}));
    expect(loadCount).toBe(2);
    await runtime.dispose();
  });

  it('插件包加载失败时保留明确的失败状态', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    const loadError = new Error('无法加载插件包');
    const source: AppPluginPackageSource<never> = {
      type: 'package',
      manifest: {
        id: 'test.failed-package',
        version: '1.0.0',
        capabilities: [],
        name: { en: 'Failed package', zh: '失败插件包' },
        description: { en: 'Failed package', zh: '失败插件包' },
        icon: PlaceholderIcon,
      },
      async load() {
        throw loadError;
      },
      adapt(module) {
        return module;
      },
    };

    await expect(
      runtime.installPackage(createModuleApplicationPlugin(source), Object.freeze({})),
    ).rejects.toBe(loadError);
    expect(runtime.getState(source.manifest.id)).toEqual({
      type: 'failed',
      version: source.manifest.version,
      error: loadError,
    });
    await runtime.dispose();
  });
});

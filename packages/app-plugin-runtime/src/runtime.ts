import { Context, type Fiber } from '@deepseek-ai/cordis';
import type { ThemeRuntime } from '@ririv/theme-runtime';
import { AppContributionService } from './contributions';
import { UiSlotService } from './uiSlots';
import { createAppPluginThemeRuntime } from './theme';
import type {
  AppPluginConfiguration,
  AppPluginDefinition,
  AppPluginRuntimeState,
  UiListSlotOrder,
} from './types';
import { parseAppPluginCapabilities } from './types';
import type { ApplicationPluginPackage } from './applicationPackage';

declare module '@deepseek-ai/cordis' {
  interface Context {
    appPluginConfiguration?: AppPluginConfiguration;
  }
}

type RuntimeListener = () => void;

type InstalledPlugin = {
  definition: AppPluginDefinition;
  fiber: Fiber;
};

export class AppPluginRuntime {
  readonly context = new Context();

  private readonly installed = new Map<string, InstalledPlugin>();
  private readonly states = new Map<string, AppPluginRuntimeState>();
  private readonly listeners = new Set<RuntimeListener>();
  private readonly runtimeServicesFiber: Fiber;
  private contributionService: AppContributionService | null = null;
  private uiSlotService: UiSlotService | null = null;
  private contributionUnsubscribe: (() => void) | null = null;
  private uiSlotUnsubscribe: (() => void) | null = null;
  private disposed = false;

  constructor(
    private readonly themeRuntime: ThemeRuntime,
    initialUiSlotOrder: UiListSlotOrder = {},
  ) {
    const provideRuntimeServices = {
      name: 'infinity.app-plugin-services',
      provide: ['appContributions', 'uiSlots', 'theme'],
      apply: (context: Context) => {
        this.contributionService = new AppContributionService(context);
        this.uiSlotService = new UiSlotService(context, initialUiSlotOrder);
        context.provide('theme', createAppPluginThemeRuntime(this.themeRuntime));
      },
    };
    this.runtimeServicesFiber = this.context.plugin(provideRuntimeServices);
  }

  get contributions(): AppContributionService {
    if (!this.contributionService) {
      throw new Error('Cordis 应用贡献服务尚未就绪');
    }
    return this.contributionService;
  }

  get uiSlots(): UiSlotService {
    if (!this.uiSlotService) {
      throw new Error('Cordis 界面 Slot 服务尚未就绪');
    }
    return this.uiSlotService;
  }

  get theme(): ThemeRuntime {
    return this.themeRuntime;
  }

  async ready(): Promise<void> {
    await this.runtimeServicesFiber.await();
    if (!this.contributionService || !this.uiSlotService) {
      throw new Error('Cordis 应用插件服务初始化失败');
    }
    this.contributionUnsubscribe ??= this.contributionService.subscribe(() => this.notify());
    this.uiSlotUnsubscribe ??= this.uiSlotService.subscribe(() => this.notify());
  }

  async install(
    definition: AppPluginDefinition,
    configuration: AppPluginConfiguration = Object.freeze({}),
  ): Promise<void> {
    parseAppPluginCapabilities(definition.capabilities);
    await this.installResolved(
      definition.id,
      definition.version,
      configuration,
      async () => definition,
    );
  }

  async installPackage(
    source: ApplicationPluginPackage,
    configuration: AppPluginConfiguration,
    prepareRequirements?: () => Promise<void>,
  ): Promise<void> {
    parseAppPluginCapabilities(source.manifest.capabilities);
    await this.installResolved(
      source.manifest.id,
      source.manifest.version,
      configuration,
      async () => {
        const activation = await source.load();
        return { ...source.manifest, apply: activation.apply };
      },
      prepareRequirements,
    );
  }

  private async installResolved(
    pluginId: string,
    version: string,
    configuration: AppPluginConfiguration,
    resolve: () => Promise<AppPluginDefinition>,
    prepareRequirements?: () => Promise<void>,
  ): Promise<void> {
    this.assertCanInstall(pluginId);
    this.setState(pluginId, { type: 'activating', version });
    let fiber: Fiber | null = null;

    try {
      const definition = await resolve();
      if (definition.id !== pluginId || definition.version !== version) {
        throw new Error(`应用插件解析结果与清单不一致：${pluginId}`);
      }
      let applied = false;
      fiber = this.context.plugin({
        name: definition.id,
        inject: [...definition.capabilities, ...(definition.requires ?? [])],
        apply: async (context) => {
          const cleanup = await definition.apply(
            context.extend({
              appPluginIdentity: Object.freeze({
                pluginId: definition.id,
                provides: definition.provides ?? [],
              }),
              appPluginConfiguration: configuration,
            }),
          );
          applied = true;
          return cleanup;
        },
      });
      // Cordis 自己等待具名服务。管理器只报告选定的提供者加载失败，避免消费者无限等待。
      await prepareRequirements?.();
      await fiber.await();
      if (!applied) {
        const missing = (definition.requires ?? []).filter((service) => !this.context.get(service));
        throw new Error(`应用插件 ${definition.name.zh} 的所需服务尚未就绪：${missing.join('、')}`);
      }
      for (const service of definition.provides ?? []) {
        if (!this.contributions.providesPreview(pluginId, service)) {
          throw new Error(`应用插件 ${definition.name.zh} 未注册声明的服务：${service}`);
        }
      }
      this.installed.set(definition.id, { definition, fiber });
      this.setState(definition.id, { type: 'active', version: definition.version });
    } catch (error) {
      const normalized = error instanceof Error ? error : new Error(String(error));
      await fiber?.dispose();
      this.setState(pluginId, {
        type: 'failed',
        version,
        error: normalized,
      });
      throw normalized;
    }
  }

  async uninstall(pluginId: string): Promise<void> {
    this.assertActive();
    const installed = this.installed.get(pluginId);
    if (!installed) throw new Error(`应用插件尚未启用：${pluginId}`);

    this.setState(pluginId, {
      type: 'deactivating',
      version: installed.definition.version,
    });
    await installed.fiber.dispose();
    this.installed.delete(pluginId);
    this.setState(pluginId, { type: 'inactive' });
  }

  getState(pluginId: string): AppPluginRuntimeState {
    return this.states.get(pluginId) ?? { type: 'inactive' };
  }

  subscribe(listener: RuntimeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.contributionUnsubscribe?.();
    this.contributionUnsubscribe = null;
    this.uiSlotUnsubscribe?.();
    this.uiSlotUnsubscribe = null;
    await this.context.fiber.dispose();
    this.themeRuntime.dispose();
    this.installed.clear();
    this.states.clear();
    this.notify();
  }

  private setState(pluginId: string, state: AppPluginRuntimeState): void {
    this.states.set(pluginId, state);
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('应用插件运行时已经销毁');
  }

  private assertCanInstall(pluginId: string): void {
    this.assertActive();
    const currentState = this.states.get(pluginId);
    if (
      this.installed.has(pluginId) ||
      (currentState && currentState.type !== 'inactive' && currentState.type !== 'failed')
    ) {
      throw new Error(`应用插件已经存在：${pluginId}`);
    }
  }
}

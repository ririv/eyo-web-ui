import {
  applicationPluginRuntimeId,
  type ApplicationPluginPackage,
  type BundledApplicationPlugin,
} from './applicationPackage';
import { resolveApplicationPluginConfiguration } from './applicationConfiguration';
import { createApplicationPluginDependencies } from './applicationPluginDependencies';
import type { AppPluginRuntime } from './runtime';
import type {
  AppPluginCapability,
  AppPluginConfiguration,
  AppPluginConfigurationValue,
  AppPluginManifest,
  AppPluginRuntimeState,
  AppPluginServiceKey,
  AppPluginServiceProviders,
  LocalizedText,
} from './types';

type Activation = 'enabled' | 'disabled';
export type ApplicationPluginRecord = Readonly<{
  id: string;
  activation: Activation;
  configuration: AppPluginConfiguration;
}>;
export type ApplicationPluginSnapshot = Readonly<{
  format: 'infinity.builtin-plugin-preferences';
  version: 1;
  records: readonly ApplicationPluginRecord[];
}>;
export type ApplicationPluginStorage = Readonly<{
  read(): Promise<unknown>;
  replace(snapshot: ApplicationPluginSnapshot): Promise<void>;
}>;
export type ApplicationPluginView = Readonly<{
  manifest: AppPluginManifest;
  runtimeId: string;
  activation: Activation;
  configuration: AppPluginConfiguration;
  state: AppPluginRuntimeState;
  requirements: readonly Readonly<{ service: AppPluginServiceKey; providerName: LocalizedText }>[];
  requiredBy: readonly LocalizedText[];
}>;
export type ApplicationPluginManagerState =
  | Readonly<{ type: 'loading' }>
  | Readonly<{ type: 'failed'; error: Error }>
  | Readonly<{
      type: 'ready';
      operation: { type: 'idle' } | { type: 'changing'; pluginId: string };
    }>;

type Entry = Readonly<{
  package: ApplicationPluginPackage;
  activation: Activation;
  configuration: AppPluginConfiguration;
}>;
const errorValue = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

/** Manages configuration and activation of modules bundled with the application. */
export function createApplicationPluginManager(deps: {
  runtime: AppPluginRuntime;
  storage: ApplicationPluginStorage;
  bundled: readonly BundledApplicationPlugin[];
  providers?: AppPluginServiceProviders;
}) {
  const manifests = new Map(deps.bundled.map(({ package: pkg }) => [pkg.manifest.id, pkg.manifest]));
  let dependencies = createApplicationPluginDependencies(manifests, deps.providers ?? {});
  const entries = new Map<string, Entry>();
  const failures = new Map<string, Error>();
  const listeners = new Set<() => void>();
  let state: ApplicationPluginManagerState = { type: 'loading' };
  let initializePromise: Promise<void> | null = null;
  let startPromise: Promise<void> | null = null;
  const restorePromises = new Map<string, Promise<void>>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const snapshot = (next: ReadonlyMap<string, Entry>): ApplicationPluginSnapshot => ({
    format: 'infinity.builtin-plugin-preferences',
    version: 1,
    records: [...next.values()].map((entry) => ({
      id: entry.package.manifest.id,
      activation: entry.activation,
      configuration: entry.configuration,
    })),
  });
  async function activate(entry: Entry, prepareRequirements?: () => Promise<void>) {
    await deps.runtime.installPackage(
      {
        ...entry.package,
        manifest: {
          ...entry.package.manifest,
          id: applicationPluginRuntimeId(entry.package.manifest.id),
        },
      },
      entry.configuration,
      prepareRequirements,
    );
  }

  function enabledProviders(source: ReadonlyMap<string, Entry>) {
    const providers: Partial<Record<AppPluginServiceKey, string>> = {};
    for (const [id, entry] of source) {
      if (entry.activation !== 'enabled') continue;
      for (const service of entry.package.manifest.provides ?? []) {
        if (providers[service]) throw new Error(`服务 ${service} 有多个已启用的提供方`);
        providers[service] = id;
      }
    }
    return providers;
  }

  function resolveDependencies(source: ReadonlyMap<string, Entry>) {
    // 已启用的提供者就是当前绑定。目录默认值只用于选择要随插件一起启用的依赖。
    return createApplicationPluginDependencies(manifests, { ...deps.providers, ...enabledProviders(source) });
  }

  async function checkProviders(graph: typeof dependencies, id: string, prepare: (id: string) => Promise<void>) {
    await Promise.all(graph.providersFor(id).map(async (provider) => {
      await prepare(provider);
      if (!isActive(provider)) throw new Error(`无法加载必需的应用插件：${requireEntry(provider).package.manifest.name.zh}`);
    }));
  }

  function withEnabledDependencies(source: ReadonlyMap<string, Entry>, ids: readonly string[]) {
    const result = new Map(source);
    for (const id of resolveDependencies(source).dependencyClosure(ids)) {
      const entry = source.get(id)!;
      if (entry.activation === 'disabled') result.set(id, { ...entry, activation: 'enabled' });
    }
    return result;
  }

  async function initialize() {
    initializePromise ??= (async () => {
      try {
        await deps.runtime.ready();
        for (const registration of deps.bundled) {
          const pkg = registration.package;
          if (entries.has(pkg.manifest.id)) throw new Error(`内置应用插件重复：${pkg.manifest.id}`);
          entries.set(pkg.manifest.id, {
            package: pkg,
            activation: registration.defaultActivation,
            configuration: resolveApplicationPluginConfiguration(pkg.manifest, null),
          });
        }
        const stored = await deps.storage.read();
        if (stored === null) {
          enableStartupDependencies();
          return;
        }
        if (
          !stored ||
          typeof stored !== 'object' ||
          !('format' in stored) ||
          stored.format !== 'infinity.builtin-plugin-preferences' ||
          !('version' in stored) ||
          stored.version !== 1 ||
          !('records' in stored) ||
          !Array.isArray(stored.records)
        )
          throw new Error('应用插件注册表无效');
        const seen = new Set<string>();
        for (const record of stored.records) {
          if (
            !record ||
            typeof record !== 'object' ||
            !['enabled', 'disabled'].includes(record.activation) ||
            typeof record.id !== 'string' ||
            !('configuration' in record)
          )
            throw new Error('应用插件记录无效');
          const id = record.id;
          if (seen.has(id)) throw new Error(`应用插件记录重复：${id}`);
          seen.add(id);
          const entry = entries.get(id);
          // 构建目录决定可加载模块，偏好不会注册新模块。
          if (!entry) continue;
          entries.set(id, {
            ...entry,
            activation: record.activation,
            configuration: resolveApplicationPluginConfiguration(
              entry.package.manifest,
              record.configuration,
            ),
          });
        }
        enableStartupDependencies();
      } catch (error) {
        state = { type: 'failed', error: errorValue(error) };
        notify();
        throw error;
      }
    })();
    await initializePromise;
  }

  function enableStartupDependencies() {
    // 保存状态中的冲突仅在确认没有丢失服务时收敛：完整覆盖者替换子集。
    for (const [id, entry] of entries) {
      if (entry.activation !== 'enabled') continue;
      const services = new Set(entry.package.manifest.provides);
      for (const other of replacementsFor(id)) {
        const alternative = requireEntry(other);
        const otherServices = alternative.package.manifest.provides ?? [];
        if (services.size > otherServices.length && otherServices.every((service) => services.has(service))) {
          entries.set(other, { ...alternative, activation: 'disabled' });
        }
      }
    }
    const enabled = [...entries].filter(([, entry]) => entry.activation === 'enabled').map(([id]) => id);
    for (const [id, entry] of withEnabledDependencies(entries, enabled)) entries.set(id, entry);
    dependencies = resolveDependencies(entries);
  }

  async function restore(entry: Entry) {
    const id = entry.package.manifest.id;
    let pending = restorePromises.get(id);
    if (!pending) {
      pending = (async () => {
        try {
          await activate(entry, () => checkProviders(dependencies, id, (provider) => restore(requireEntry(provider))));
        } catch (error) {
          failures.set(id, errorValue(error));
        } finally {
          notify();
        }
      })();
      restorePromises.set(id, pending);
    }
    await pending;
  }

  const isActive = (id: string) => deps.runtime.getState(applicationPluginRuntimeId(id)).type === 'active';
  const enabledConsumers = (id: string) => dependencies.consumersOf(id)
    .filter((consumer) => entries.get(consumer)?.activation === 'enabled');
  function replacementsFor(id: string) {
    const services = new Set(requireEntry(id).package.manifest.provides);
    return [...entries].flatMap(([other, entry]) =>
      other !== id && entry.activation === 'enabled' &&
      entry.package.manifest.provides?.some((service) => services.has(service)) ? [other] : [],
    );
  }

  async function activateBatch(batch: ReadonlyMap<string, Entry>, graph: typeof dependencies) {
    const jobs = new Map<string, Promise<void>>();
    const prepare = (id: string): Promise<void> => {
      const entry = batch.get(id);
      if (!entry) return Promise.resolve();
      let job = jobs.get(id);
      if (!job) {
        job = activate(entry, () => checkProviders(graph, id, prepare));
        jobs.set(id, job);
      }
      return job;
    };
    // 等整批落定再回滚，避免加载较慢的插件在回滚后又注册服务。
    const results = await Promise.allSettled([...batch.keys()].map(prepare));
    const failures = results.flatMap((result) => result.status === 'rejected' ? [result.reason] : []);
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, '启用应用插件失败');
  }

  async function change(id: string, proposed: Map<string, Entry>) {
    if (state.type !== 'ready' || state.operation.type !== 'idle')
      throw new Error('应用插件管理尚未就绪或已有操作正在进行');
    const nextDependencies = resolveDependencies(proposed);
    state = { type: 'ready', operation: { type: 'changing', pluginId: id } };
    notify();
    const touched: { id: string; wasActive: boolean }[] = [];
    try {
      const batch = new Map<string, Entry>();
      const requested = nextDependencies.dependencyClosure(
        proposed.get(id)?.activation === 'enabled' ? [id] : [],
      );
      for (const [targetId, next] of proposed) {
        const wasActive = isActive(targetId);
        const needsActivation = requested.has(targetId) && !wasActive;
        if (targetId !== id && next === entries.get(targetId) && !needsActivation) continue;
        touched.push({ id: targetId, wasActive });
        if (wasActive) await deps.runtime.uninstall(applicationPluginRuntimeId(targetId));
        if (next.activation === 'enabled') batch.set(targetId, next);
      }
      // 先释放旧提供者，再同时挂载新插件；执行顺序由 Cordis 的服务就绪决定。
      await activateBatch(batch, nextDependencies);
      await deps.storage.replace(snapshot(proposed));
      entries.clear();
      for (const [key, entry] of proposed) entries.set(key, entry);
      dependencies = nextDependencies;
      for (const entry of touched) failures.delete(entry.id);
    } catch (error) {
      try {
        const batch = new Map<string, Entry>();
        for (const entry of touched) {
          if (isActive(entry.id)) await deps.runtime.uninstall(applicationPluginRuntimeId(entry.id));
          if (entry.wasActive) batch.set(entry.id, requireEntry(entry.id));
        }
        await activateBatch(batch, dependencies);
      } catch (rollbackError) {
        const combined = new AggregateError(
          [error, rollbackError],
          '应用插件操作失败，原运行版本恢复也失败',
        );
        failures.set(id, combined);
        throw combined;
      }
      throw error;
    } finally {
      state = { type: 'ready', operation: { type: 'idle' } };
      notify();
    }
  }

  const requireEntry = (id: string): Entry => {
    const entry = entries.get(id);
    if (!entry) throw new Error(`应用插件不存在：${id}`);
    return entry;
  };

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    list(): ApplicationPluginView[] {
      return [...entries.values()].map((entry) => {
        const manifest = entry.package.manifest;
        const runtimeId = applicationPluginRuntimeId(manifest.id);
        return {
          manifest,
          runtimeId,
          activation: entry.activation,
          configuration: entry.configuration,
          requirements: dependencies.requirementsFor(manifest.id).map(({ service, providerId }) => ({
            service,
            providerName: requireEntry(providerId).package.manifest.name,
          })),
          requiredBy: enabledConsumers(manifest.id).map((id) => requireEntry(id).package.manifest.name),
          state:
            entry.activation === 'disabled'
              ? { type: 'inactive' }
              : failures.has(manifest.id)
                ? { type: 'failed', version: manifest.version, error: failures.get(manifest.id)! }
                : deps.runtime.getState(runtimeId),
        };
      });
    },
    async prepareCapability(capability: AppPluginCapability) {
      await initialize();
      await Promise.all(
        [...entries.values()]
          .filter(
            (entry) =>
              entry.activation === 'enabled' &&
              entry.package.manifest.capabilities.includes(capability),
          )
          .map(restore),
      );
    },
    async start() {
      startPromise ??= (async () => {
        await initialize();
        await Promise.all(
          [...entries.values()].filter((entry) => entry.activation === 'enabled').map(restore),
        );
        state = { type: 'ready', operation: { type: 'idle' } };
        notify();
      })();
      await startPromise;
    },
    replacementsFor(id: string) {
      return replacementsFor(id).map((other) => requireEntry(other).package.manifest);
    },
    async setEnabled(id: string, enabled: boolean, confirmedReplacements: readonly string[] = []) {
      const entry = requireEntry(id);
      if (!enabled && enabledConsumers(id).length > 0) {
        throw new Error(`${entry.package.manifest.name.zh} 正被其他已启用的插件使用`);
      }
      const replacements = enabled ? replacementsFor(id) : [];
      if (replacements.length !== confirmedReplacements.length ||
        replacements.some((other) => !confirmedReplacements.includes(other))) {
        throw new Error('替换同服务提供方前必须确认');
      }
      const proposed = new Map(entries);
      for (const other of replacements) {
        proposed.set(other, { ...requireEntry(other), activation: 'disabled' });
      }
      proposed.set(id, { ...entry, activation: enabled ? 'enabled' : 'disabled' });
      const next = enabled ? withEnabledDependencies(proposed, [id]) : proposed;
      const providers = enabledProviders(next);
      for (const other of replacements) {
        for (const service of requireEntry(other).package.manifest.provides ?? []) {
          if (!providers[service]) throw new Error(`替换会停用未被接管的服务：${service}`);
        }
      }
      await change(id, next);
    },
    async configure(id: string, key: string, value: AppPluginConfigurationValue) {
      const previous = requireEntry(id);
      if (!previous.package.manifest.configuration?.fields.some((field) => field.key === key))
        throw new Error(`应用插件配置字段不存在：${id}.${key}`);
      const configuration = resolveApplicationPluginConfiguration(previous.package.manifest, {
        ...previous.configuration,
        [key]: value,
      });
      const proposed = new Map(entries);
      proposed.set(id, { ...previous, configuration });
      await change(id, proposed);
    },
  };
}
export type ApplicationPluginManager = ReturnType<typeof createApplicationPluginManager>;

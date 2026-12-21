import type {
  DynamicClientPluginRunner,
  DynamicPluginRegistry,
  DynamicPluginRegistrySnapshot,
  DynamicPluginRegistryStorage,
} from '@ririv/app-plugin-runtime';
import { safeErrorKind } from '@ririv/shared-kit';

const EMPTY_SNAPSHOT: DynamicPluginRegistrySnapshot = Object.freeze({
  format: 'app.dynamic-plugin-registry',
  version: 2,
  records: Object.freeze([]),
});

function snapshot(value: unknown): DynamicPluginRegistrySnapshot {
  if (value === null) return EMPTY_SNAPSHOT;
  if (
    typeof value !== 'object' ||
    !('format' in value) ||
    value.format !== 'app.dynamic-plugin-registry' ||
    !('version' in value) ||
    value.version !== 2 ||
    !('records' in value) ||
    !Array.isArray(value.records)
  ) {
    throw new Error('动态插件持久化注册表无效');
  }
  return value as DynamicPluginRegistrySnapshot;
}

type RestartTarget = Readonly<{
  ownerThreadId: string;
  pluginId: string;
  packageId: string;
}>;

function restartTargets(stored: DynamicPluginRegistrySnapshot): RestartTarget[] {
  return stored.records.flatMap((record) => {
    let packageId: string | null = null;
    switch (record.state.type) {
      case 'running':
        packageId = record.state.currentPackageId;
        break;
      case 'awaitingApproval':
      case 'failed':
        packageId = record.state.currentPackageId;
        break;
      case 'defined':
      case 'stopped':
        break;
    }
    if (packageId === null) return [];
    const pkg = record.packages.find((candidate) => candidate.packageId === packageId);
    if (!pkg) throw new Error(`动态插件恢复目标不存在：${record.pluginId}:${packageId}`);
    return [
      {
        ownerThreadId: record.ownerThreadId,
        pluginId: record.pluginId,
        packageId,
      },
    ];
  });
}

export type DynamicPluginRegistryHost = Readonly<{
  start(): Promise<void>;
  ready(): Promise<void>;
  dispose(): void;
}>;

export type DynamicPluginRegistryHostDependencies = Readonly<{
  registry: DynamicPluginRegistry;
  runner: Pick<DynamicClientPluginRunner, 'run'>;
  storage: DynamicPluginRegistryStorage;
  waitUntilRuntimeReady(): Promise<void>;
}>;

export function createDynamicPluginRegistryHost({
  registry,
  runner,
  storage,
  waitUntilRuntimeReady,
}: DynamicPluginRegistryHostDependencies): DynamicPluginRegistryHost {
  let started = false;
  let unsubscribe: (() => void) | null = null;
  let resolveReady!: () => void;
  let rejectReady!: (error: unknown) => void;
  const readyPromise = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  async function write(next: DynamicPluginRegistrySnapshot): Promise<void> {
    await storage.replace(next);
  }

  async function readStoredSnapshot(): Promise<DynamicPluginRegistrySnapshot> {
    const persisted = await storage.read();
    return persisted === null ? EMPTY_SNAPSHOT : snapshot(persisted);
  }

  return {
    async start() {
      if (started) throw new Error('动态插件 Host 注册表不能重复启动');
      started = true;
      try {
        await waitUntilRuntimeReady();
        const stored = await readStoredSnapshot();
        const targets = restartTargets(stored);
        registry.restore(stored);
        unsubscribe = registry.subscribe(write);

        for (const target of targets) {
          try {
            await runner.run(target.ownerThreadId, target.pluginId, target.packageId, 'run');
          } catch (error) {
            console.error(
              `动态插件恢复失败：${target.pluginId}:${target.packageId}`,
              safeErrorKind(error),
            );
          }
        }

        await write(registry.snapshot());
        resolveReady();
      } catch (error) {
        rejectReady(error);
        throw error;
      }
    },
    ready() {
      return readyPromise;
    },
    dispose() {
      unsubscribe?.();
      unsubscribe = null;
    },
  };
}

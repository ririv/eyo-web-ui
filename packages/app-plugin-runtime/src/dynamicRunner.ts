import type { AppPluginDefinition } from './types';
import type { AppPluginRuntime } from './runtime';
import type { DynamicPluginRegistry } from './dynamicRegistry';
import type {
  DynamicClientPackage,
  DynamicClientPluginActivation,
  DynamicPluginRunMode,
} from './dynamicTypes';
import type { ThemeRuntime } from '@ririv/theme-runtime';
import {
  createExecutablePluginDefinition,
  type ExecutableAppPluginPackage,
} from './executablePackage';

function currentPackageId(
  pkgState: ReturnType<DynamicPluginRegistry['getOwned']>['state'],
): string | null {
  switch (pkgState.type) {
    case 'defined':
      return null;
    case 'awaitingApproval':
    case 'failed':
      return pkgState.currentPackageId;
    case 'running':
      return pkgState.currentPackageId;
    case 'stopped':
      return pkgState.lastPackageId;
  }
}

export type DynamicClientPluginRunner = Readonly<{
  theme: ThemeRuntime;
  run(
    ownerThreadId: string,
    pluginId: string,
    packageId: string,
    mode: DynamicPluginRunMode,
  ): Promise<void>;
  stop(ownerThreadId: string, pluginId: string): Promise<void>;
  undefine(ownerThreadId: string, pluginId: string): Promise<void>;
}>;

export type DynamicClientPluginRunnerDependencies = Readonly<{
  runtime: AppPluginRuntime;
  registry: DynamicPluginRegistry;
  evaluate: (pkg: ExecutableAppPluginPackage) => DynamicClientPluginActivation;
}>;

export function createDynamicClientPluginRunner({
  runtime,
  registry,
  evaluate,
}: DynamicClientPluginRunnerDependencies): DynamicClientPluginRunner {
  function toDefinition(pkg: DynamicClientPackage): AppPluginDefinition {
    return createExecutablePluginDefinition(pkg, evaluate);
  }

  async function run(
    ownerThreadId: string,
    pluginId: string,
    packageId: string,
    mode: DynamicPluginRunMode,
  ): Promise<void> {
    const view = registry.getOwned(ownerThreadId, pluginId);
    const previousPackageId = currentPackageId(view.state);
    if (mode === 'update' && previousPackageId === null) {
      throw new Error(`动态插件尚无可更新的运行版本：${pluginId}`);
    }
    if (mode === 'update' && previousPackageId === packageId) {
      throw new Error(`动态插件目标版本已经在运行：${pluginId}:${packageId}`);
    }

    let previous: AppPluginDefinition | null = null;
    try {
      const target = toDefinition(registry.getOwnedPackage(ownerThreadId, pluginId, packageId));
      previous =
        previousPackageId === null
          ? null
          : toDefinition(registry.getOwnedPackage(ownerThreadId, pluginId, previousPackageId));

      if (runtime.getState(pluginId).type === 'active') {
        await runtime.uninstall(pluginId);
      }
      await runtime.install(target);
      registry.markRunning(ownerThreadId, pluginId, packageId);
      await registry.flush();
    } catch (error) {
      const normalized = error instanceof Error ? error : new Error(String(error));
      let restoredPackageId =
        runtime.getState(pluginId).type === 'active' ? previousPackageId : null;
      if (previous && restoredPackageId === null) {
        try {
          await runtime.install(previous);
          restoredPackageId = previous.version;
        } catch (restoreError) {
          const restoreMessage =
            restoreError instanceof Error ? restoreError.message : String(restoreError);
          const combined = new Error(
            `动态插件运行失败，并且无法恢复旧 Package：${normalized.message}；恢复错误：${restoreMessage}`,
            { cause: normalized },
          );
          registry.markFailed(ownerThreadId, pluginId, null, packageId, combined);
          await registry.flush();
          throw combined;
        }
      }
      registry.markFailed(ownerThreadId, pluginId, restoredPackageId, packageId, normalized);
      await registry.flush();
      throw normalized;
    }
  }

  async function stop(ownerThreadId: string, pluginId: string): Promise<void> {
    const view = registry.getOwned(ownerThreadId, pluginId);
    const lastPackageId = currentPackageId(view.state);
    if (runtime.getState(pluginId).type === 'active') {
      await runtime.uninstall(pluginId);
    }
    registry.markStopped(ownerThreadId, pluginId, lastPackageId);
    await registry.flush();
  }

  async function undefine(ownerThreadId: string, pluginId: string): Promise<void> {
    await stop(ownerThreadId, pluginId);
    registry.remove(ownerThreadId, pluginId);
    await registry.flush();
  }

  return {
    get theme() {
      return runtime.theme;
    },
    run,
    stop,
    undefine,
  };
}

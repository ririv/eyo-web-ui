import { pathToFileURL } from 'node:url';
import type {
  NodePluginModule,
  NodePluginActivation,
  NodePluginPackage,
  NodePluginPackageSource,
} from './types';

let moduleGeneration = 0;

export function adaptNodePluginModule(module: unknown): NodePluginActivation {
  if (
    typeof module !== 'object' ||
    module === null ||
    !('activate' in module) ||
    typeof module.activate !== 'function'
  ) {
    throw new Error('Eyo Node 插件必须导出 activate(context) 函数');
  }
  const pluginModule = module as NodePluginModule;
  return {
    async apply(context) {
      await context.effect(async () => {
        const dispose = await pluginModule.activate(context);
        if (typeof dispose !== 'function') {
          throw new Error('Eyo Node 插件的 activate(context) 必须返回清理函数');
        }
        return dispose;
      }, 'Eyo Node 插件生命周期');
    },
  };
}

export function createNodePluginPackageSource<Module>(
  pluginPackage: NodePluginPackage,
  adapt: (module: Module) => NodePluginActivation,
): NodePluginPackageSource<Module> {
  return {
    package: pluginPackage,
    async load() {
      moduleGeneration += 1;
      const moduleUrl = pathToFileURL(pluginPackage.entryPath);
      moduleUrl.searchParams.set('plugin_generation', String(moduleGeneration));
      return import(moduleUrl.href) as Promise<Module>;
    },
    adapt,
  };
}

export function createActivatableNodePluginSource(
  pluginPackage: NodePluginPackage,
): NodePluginPackageSource<unknown> {
  return createNodePluginPackageSource(pluginPackage, adaptNodePluginModule);
}

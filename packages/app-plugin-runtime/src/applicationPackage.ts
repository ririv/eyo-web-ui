import type { AppPluginActivation, AppPluginManifest, AppPluginPackageSource } from './types';

/** 包的执行入口不携带内置或外部安装策略。 */
export type ApplicationPluginPackage = Readonly<{
  manifest: AppPluginManifest;
  load(): Promise<AppPluginActivation>;
}>;

export type BundledApplicationPlugin = Readonly<{
  package: ApplicationPluginPackage;
  defaultActivation: 'enabled' | 'disabled';
}>;

/** 应用包与会话动态定义使用不同实例空间，来源不参与实例身份。 */
export const applicationPluginRuntimeId = (id: string): string => `app-package:${id}`;

export function createModuleApplicationPlugin<Module>(
  source: AppPluginPackageSource<Module>,
): ApplicationPluginPackage {
  return {
    manifest: source.manifest,
    async load() {
      return source.adapt(await source.load());
    },
  };
}

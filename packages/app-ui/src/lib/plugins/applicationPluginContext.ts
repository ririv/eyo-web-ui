import { getContext, setContext } from 'svelte';
import type { ApplicationPluginManager } from '@ririv/app-plugin-runtime';

const APPLICATION_PLUGINS = Symbol('application-plugins');

export function provideApplicationPlugins(manager: ApplicationPluginManager): void {
  setContext(APPLICATION_PLUGINS, manager);
}

export function useApplicationPlugins(): ApplicationPluginManager {
  const manager = getContext<ApplicationPluginManager | undefined>(APPLICATION_PLUGINS);
  if (!manager) throw new Error('应用插件管理上下文不存在');
  return manager;
}

import { getContext, setContext } from 'svelte';
import type { AppPluginRuntime } from '@ririv/app-plugin-runtime';

const APP_PLUGIN_RUNTIME_CONTEXT = Symbol('app-plugin-runtime');

export type AppPluginInfrastructureState = 'disabled' | 'loading' | 'ready' | 'failed';

export type AppPluginRuntimeContext = Readonly<{
  runtime: AppPluginRuntime;
  getInfrastructureState(): AppPluginInfrastructureState;
}>;

export function provideAppPluginRuntime(
  runtime: AppPluginRuntime,
  getInfrastructureState: () => AppPluginInfrastructureState,
): void {
  setContext<AppPluginRuntimeContext>(APP_PLUGIN_RUNTIME_CONTEXT, {
    runtime,
    getInfrastructureState,
  });
}

export function getAppPluginRuntimeContext(): AppPluginRuntimeContext | undefined {
  return getContext<AppPluginRuntimeContext | undefined>(APP_PLUGIN_RUNTIME_CONTEXT);
}

export function getAppPluginRuntime(): AppPluginRuntime | undefined {
  return getAppPluginRuntimeContext()?.runtime;
}

export function useAppPluginRuntime(): AppPluginRuntime {
  const runtime = getAppPluginRuntime();
  if (!runtime) throw new Error('应用插件运行时上下文不存在');
  return runtime;
}

export function useAppPluginRuntimeContext(): AppPluginRuntimeContext {
  const context = getAppPluginRuntimeContext();
  if (!context) throw new Error('应用插件运行时上下文不存在');
  return context;
}

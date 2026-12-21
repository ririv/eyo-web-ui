import type { AppPluginCapability, ApplicationPluginManager } from '@ririv/app-plugin-runtime';

export type PluginInfrastructureState =
  | { type: 'disabled' }
  | { type: 'loading' }
  | { type: 'ready' }
  | { type: 'failed'; error: Error };

/** 启动层只投影就绪状态；包恢复、能力预热和单插件错误由统一管理器负责。 */
export function createPluginInfrastructure(
  manager: Pick<ApplicationPluginManager, 'start' | 'prepareCapability'>,
  onState: (state: PluginInfrastructureState) => void,
) {
  let state: PluginInfrastructureState = { type: 'loading' };
  let startPromise: Promise<void> | null = null;
  const fail = (error: unknown): Error => {
    const normalized = error instanceof Error ? error : new Error(String(error));
    state = { type: 'failed', error: normalized };
    onState(state);
    return normalized;
  };
  const start = (): Promise<void> => {
    startPromise ??= manager
      .start()
      .then(() => {
        state = { type: 'ready' };
        onState(state);
      })
      .catch((error) => {
        fail(error);
      });
    return startPromise;
  };
  return {
    start,
    async prepare(capability: AppPluginCapability) {
      try {
        await manager.prepareCapability(capability);
      } catch (error) {
        throw fail(error);
      }
    },
    async ready() {
      await start();
      if (state.type === 'failed') throw state.error;
    },
  };
}

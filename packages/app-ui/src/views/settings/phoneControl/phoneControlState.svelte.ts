import { onMount } from 'svelte';
import { watchSettingsStatus } from '$lib/android/settingsStatusWatch';
import type { PhoneControlStatus } from '$lib/android/phoneControl';
import * as m from '$lib/paraglide/messages.js';

export type PhoneControlView =
  | { type: 'loading' }
  | { type: 'ready'; status: PhoneControlStatus }
  | { type: 'error' };

/**
 * 手机操控设置的宿主状态。
 * 授权、无障碍和连接由设置页公共时钟在前台同步。
 * 同一时间只允许一个操作，操作期间的轮询结果用 revision 丢弃，避免旧状态覆盖新结果。
 * 失败不弹通知：记录最近一次失败的操作与原因，由界面在对应内容处就地提示，下次操作开始时清除。
 * 必须在组件初始化期间调用，轮询随组件挂载与卸载。
 */
export function usePhoneControlState<Operation extends string>(
  load: () => Promise<PhoneControlStatus>,
  onApply?: (status: PhoneControlStatus) => void,
) {
  let view = $state<PhoneControlView>({ type: 'loading' });
  let working = $state<Operation | 'refresh' | null>(null);
  let failure = $state<{ operation: Operation | 'refresh'; message: string } | null>(null);
  let revision = 0;

  function apply(status: PhoneControlStatus) {
    onApply?.(status);
    view = { type: 'ready', status };
  }

  function fail(operation: Operation | 'refresh', error: unknown) {
    failure = {
      operation,
      message: error instanceof Error ? error.message : m.android_backend_failed(),
    };
  }

  async function run(operation: Operation | 'refresh', action: () => Promise<PhoneControlStatus>) {
    if (working !== null) return;
    const currentRevision = ++revision;
    working = operation;
    failure = null;
    try {
      const status = await action();
      if (currentRevision === revision) apply(status);
    } catch (error) {
      if (currentRevision !== revision) return;
      fail(operation, error);
      if (view.type === 'loading') view = { type: 'error' };
    } finally {
      working = null;
    }
  }

  const refresh = () => void run('refresh', load);

  onMount(() => {
    const stop = watchSettingsStatus(async () => {
      if (working !== null) return;
      if (view.type === 'loading') return run('refresh', load);
      const currentRevision = revision;
      try {
        const status = await load();
        if (currentRevision === revision) apply(status);
      } catch (error) {
        if (currentRevision === revision) {
          fail('refresh', error);
          view = { type: 'error' };
        }
      }
    });
    return () => {
      revision++;
      stop();
    };
  });

  return {
    get view() {
      return view;
    },
    get failure() {
      return failure;
    },
    clearFailure() {
      failure = null;
    },
    get working() {
      return working;
    },
    get busy() {
      return view.type === 'loading' || working !== null;
    },
    run,
    refresh,
  };
}

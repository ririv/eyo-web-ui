import { watchSettingsStatus, type StatusRefresh } from './settingsStatusWatch';

export type PolledStatusView<T> =
  | { type: 'loading' }
  | { type: 'ready'; value: T }
  | { type: 'error' };

/**
 * 设置页里由宿主报告、但会在 App 外被改变的状态（系统授权、外部 App 安装等）。
 * 由设置页公共时钟在前台刷新，返回应用时立即同步。
 * 同一时间只允许一个操作，操作期间的轮询结果用 revision 丢弃，避免旧状态覆盖新结果。
 */
export function createPolledStatus<T, Target extends string>(
  load: () => Promise<T>,
  onError: (error: unknown) => void,
  onRead?: (value: T, reason: StatusRefresh) => void | Promise<void>,
) {
  let view = $state<PolledStatusView<T>>({ type: 'loading' });
  let working = $state<Target | 'refresh' | null>(null);
  let revision = 0;

  async function run(target: Target | 'refresh', action: () => Promise<T>) {
    if (working) return;
    const currentRevision = ++revision;
    working = target;
    try {
      const value = await action();
      if (currentRevision === revision) view = { type: 'ready', value };
    } catch (error) {
      if (currentRevision !== revision) return;
      onError(error);
      if (view.type === 'loading') view = { type: 'error' };
    } finally {
      working = null;
    }
  }

  async function read(reason: StatusRefresh) {
    if (working || (view.type === 'error' && reason === 'tick')) return;
    const currentRevision = revision;
    const initial = view.type !== 'ready';
    if (initial) working = 'refresh';
    let value: T;
    try {
      value = await load();
    } catch (error) {
      if (initial && currentRevision === revision) {
        view = { type: 'error' };
        onError(error);
      }
      return;
    } finally {
      if (initial) working = null;
    }
    if (currentRevision !== revision || document.hidden) return;
    view = { type: 'ready', value };
    await onRead?.(value, reason);
  }

  const refresh = () => void read('initial');

  /** 在组件 onMount 中调用，返回值用于卸载时停止轮询。 */
  function start() {
    const stop = watchSettingsStatus(read);
    return () => {
      revision++;
      stop();
    };
  }

  return {
    get view() {
      return view;
    },
    get working() {
      return working;
    },
    run,
    refresh,
    start,
  };
}

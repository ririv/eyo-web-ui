import {
  STARTUP_TRACE_KEY,
  STARTUP_TRACE_LIMIT,
  STARTUP_TRACE_RELAY_EVENT,
  STARTUP_TRACE_RELAY_REQUEST,
  STARTUP_TRACE_RELAY_READY,
  parseStartupTraceSnapshot,
  type StartupTraceSnapshot,
  type StartupTraceEntry,
  type StartupTraceEvent,
  type UpdateTarget,
} from './startupTraceProtocol';

/** 开发态在此 sessionStorage 键保留最新记录；同标签页刷新不清空，关闭标签页即结束。 */
export { STARTUP_TRACE_KEY, STARTUP_TRACE_LIMIT } from './startupTraceProtocol';

export type { StartupTraceEntry, StartupTraceEvent } from './startupTraceProtocol';

type TraceHost = {
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  pageStartedAt: number;
  now: () => Date;
  write: (entry: StartupTraceEntry) => void;
  storageError: () => void;
};

/** 有界、仅含状态类别的启动追踪；存储失败必须报告，但不能阻断应用启动。 */
export function createStartupTrace(host: TraceHost) {
  return (event: StartupTraceEvent) => {
    const entry: StartupTraceEntry = {
      at: host.now().toISOString(),
      pageStartedAt: host.pageStartedAt,
      event,
    };
    host.write(entry);
    try {
      const stored = host.storage.getItem(STARTUP_TRACE_KEY);
      const entries: unknown = stored === null ? [] : JSON.parse(stored);
      if (!Array.isArray(entries)) throw new Error('启动追踪记录不是数组');
      host.storage.setItem(
        STARTUP_TRACE_KEY,
        JSON.stringify([...entries.slice(-(STARTUP_TRACE_LIMIT - 1)), entry]),
      );
    } catch {
      host.storageError();
    }
  };
}

export function classifyStartupUpdate(path: string): UpdateTarget {
  // 只保留类别，不能把热更新路径中的本机目录、查询参数等写入日志。
  const pathname = path.split('?')[0];
  if (pathname.endsWith('/App.svelte')) return 'root';
  if (pathname.endsWith('.css')) return 'styles';
  if (pathname.includes('/paraglide/')) return 'i18n';
  if (pathname.includes('/navigation/') || pathname.endsWith('/appState.svelte.ts'))
    return 'navigation';
  return 'other';
}

/** 同步既有快照，不要求开发者能打开内嵌浏览器控制台；重连后可重发同一份记录。 */
export function createStartupTracePublisher(host: {
  storage: Pick<Storage, 'getItem'>;
  pageStartedAt: number;
  send: (snapshot: StartupTraceSnapshot) => void;
  error: () => void;
}) {
  return () => {
    try {
      const stored = host.storage.getItem(STARTUP_TRACE_KEY);
      if (stored === null) return;
      host.send(
        parseStartupTraceSnapshot({
          pageStartedAt: host.pageStartedAt,
          entries: JSON.parse(stored),
        }),
      );
    } catch {
      host.error();
    }
  };
}

let browserTrace: ReturnType<typeof createStartupTrace> | undefined;
let relayConnection: 'waiting' | 'ready' = 'waiting';
const publishTrace =
  import.meta.env.DEV && import.meta.hot && typeof window !== 'undefined'
    ? createStartupTracePublisher({
        storage: { getItem: (key) => window.sessionStorage.getItem(key) },
        pageStartedAt: performance.timeOrigin,
        send: (snapshot) => import.meta.hot!.send(STARTUP_TRACE_RELAY_EVENT, snapshot),
        error: () => console.warn('[StartupTrace] 开发服务同步失败，标签页记录仍可用于追溯'),
      })
    : undefined;
function publishIfConnected() {
  // 断线期间只更新有界的本地快照，不把每次变化堆入 HMR 的发送队列。
  if (relayConnection === 'ready') publishTrace?.();
}
if (import.meta.env.DEV && typeof window !== 'undefined') {
  browserTrace = createStartupTrace({
    storage: {
      getItem: (key) => window.sessionStorage.getItem(key),
      setItem: (key, value) => {
        window.sessionStorage.setItem(key, value);
        publishIfConnected();
      },
    },
    pageStartedAt: performance.timeOrigin,
    now: () => new Date(),
    write: (entry) => console.info('[StartupTrace]', entry),
    storageError: () => console.warn('[StartupTrace] 标签页日志无法保存，请读取控制台记录'),
  });
}

/** 仅开发构建记录；生产构建不读取存储，也不输出追踪日志。 */
export function traceStartup(event: StartupTraceEvent) {
  browserTrace?.(event);
}

if (import.meta.hot) {
  // 一次握手确认中继可用；即便本模块晚于 WebSocket 建连执行，也能补发旧记录。
  const connected = () => import.meta.hot!.send(STARTUP_TRACE_RELAY_REQUEST);
  const disconnected = () => {
    relayConnection = 'waiting';
  };
  const relayReady = () => {
    relayConnection = 'ready';
    publishIfConnected();
  };
  import.meta.hot.on(STARTUP_TRACE_RELAY_READY, relayReady);
  import.meta.hot.on('vite:ws:connect', connected);
  import.meta.hot.on('vite:ws:disconnect', disconnected);
  connected();
  const beforeUpdate = (payload: { updates: { path: string }[] }) =>
    traceStartup({
      type: 'hmr-before-update',
      targets: [...new Set(payload.updates.map((update) => classifyStartupUpdate(update.path)))],
      count: payload.updates.length,
    });
  const afterUpdate = () => traceStartup({ type: 'hmr-after-update' });
  const fullReload = () => traceStartup({ type: 'hmr-full-reload' });
  const error = () => traceStartup({ type: 'hmr-error' });
  const visibility = () => traceStartup({ type: 'visibility', state: document.visibilityState });
  import.meta.hot.on('vite:beforeUpdate', beforeUpdate);
  import.meta.hot.on('vite:afterUpdate', afterUpdate);
  import.meta.hot.on('vite:beforeFullReload', fullReload);
  import.meta.hot.on('vite:error', error);
  document.addEventListener('visibilitychange', visibility);
  import.meta.hot.dispose(() => {
    import.meta.hot!.off('vite:ws:connect', connected);
    import.meta.hot!.off('vite:ws:disconnect', disconnected);
    import.meta.hot!.off(STARTUP_TRACE_RELAY_READY, relayReady);
    import.meta.hot!.off('vite:beforeUpdate', beforeUpdate);
    import.meta.hot!.off('vite:afterUpdate', afterUpdate);
    import.meta.hot!.off('vite:beforeFullReload', fullReload);
    import.meta.hot!.off('vite:error', error);
    document.removeEventListener('visibilitychange', visibility);
  });
}

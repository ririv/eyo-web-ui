/** 只传递启动状态元数据，不传正文、地址、路径或错误堆栈。 */
export const STARTUP_TRACE_KEY = 'app.startup-trace';
export const STARTUP_TRACE_LIMIT = 100;
export const STARTUP_TRACE_RELAY_EVENT = 'web-ui:startup-trace';
export const STARTUP_TRACE_RELAY_REQUEST = 'web-ui:startup-trace:request';
export const STARTUP_TRACE_RELAY_READY = 'web-ui:startup-trace:ready';
export const STARTUP_TRACE_RELAY_PATH = '/__web_ui_dev/startup-trace';

type TraceValue = string | number | boolean | string[];
export type StartupTraceEntry = {
  at: string;
  /** 同一次文档加载保持不变，用来区分刷新与仅根组件重建。 */
  pageStartedAt: number;
  event: StartupTraceEvent;
};
export type StartupTraceSnapshot = {
  pageStartedAt: number;
  entries: StartupTraceEntry[];
};

const lifecycleEvents = new Set([
  'root-created',
  'root-mounted',
  'root-destroyed',
  'startup-outro-start',
  'startup-outro-end',
]);
const emptyEvents = new Set(['hmr-after-update', 'hmr-full-reload', 'hmr-error']);
const categories = {
  core: ['loading', 'ready', 'themeRecovery', 'failed'],
  plugins: ['disabled', 'loading', 'ready', 'failed'],
  bridge: [
    'waiting_for_host_bridge',
    'waiting_for_ws_address',
    'connecting_ws',
    'initializing_backend',
    'waiting_for_initial_state',
    'ready',
    'disconnected',
    'embedded_backend_startup_failed',
    'embedded_backend_disconnected',
  ],
  source: ['runtime', 'mock'],
  state: ['hidden', 'visible'],
} as const;
const updateTargets = ['root', 'styles', 'navigation', 'i18n', 'other'];

export type UpdateTarget = 'root' | 'styles' | 'navigation' | 'i18n' | 'other';
/** 浏览器与开发服务共用的事件和类型，解析前的未知 JSON 不作为已验证状态使用。 */
export type StartupTraceEvent =
  | {
      type:
        | 'root-created'
        | 'root-mounted'
        | 'root-destroyed'
        | 'startup-outro-start'
        | 'startup-outro-end';
      instance: string;
    }
  | {
      type: 'startup-state';
      instance: string;
      initialized: boolean;
      core: (typeof categories.core)[number];
      plugins: (typeof categories.plugins)[number];
      bridge: (typeof categories.bridge)[number];
      visible: boolean;
      source: (typeof categories.source)[number];
    }
  | { type: 'hmr-before-update'; targets: UpdateTarget[]; count: number }
  | { type: 'hmr-after-update' | 'hmr-full-reload' | 'hmr-error' }
  | { type: 'visibility'; state: (typeof categories.state)[number] };

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('启动追踪必须是对象');
  return value as Record<string, unknown>;
}

function timestamp(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0)
    throw new Error('启动追踪时间无效');
  return value;
}

/** 接收边界重建字段白名单；额外字段不会进入开发服务。 */
export function parseStartupTraceSnapshot(value: unknown): StartupTraceSnapshot {
  const snapshot = object(value);
  if (!Array.isArray(snapshot.entries) || snapshot.entries.length > STARTUP_TRACE_LIMIT)
    throw new Error('启动追踪记录数量无效');
  const entries = snapshot.entries.map((value): StartupTraceEntry => {
    const entry = object(value);
    if (
      typeof entry.at !== 'string' ||
      !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(entry.at) ||
      entry.at.length > 32
    )
      throw new Error('启动追踪日期无效');
    const source = object(entry.event);
    const type = source.type;
    if (typeof type !== 'string') throw new Error('启动追踪事件类型无效');
    const event: Record<string, TraceValue> = { type };
    const instance = () => {
      if (
        typeof source.instance !== 'string' ||
        source.instance.length > 80 ||
        !/^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/.test(source.instance)
      )
        throw new Error('启动追踪实例无效');
      event.instance = source.instance;
    };
    const category = (key: keyof typeof categories) => {
      const item = source[key];
      if (typeof item !== 'string' || !(categories[key] as readonly string[]).includes(item))
        throw new Error('启动追踪类别无效');
      event[key] = item;
    };
    if (lifecycleEvents.has(type)) instance();
    else if (type === 'startup-state') {
      instance();
      for (const key of ['core', 'plugins', 'bridge', 'source'] as const) category(key);
      for (const key of ['initialized', 'visible']) {
        if (typeof source[key] !== 'boolean') throw new Error('启动追踪状态无效');
        event[key] = source[key];
      }
    } else if (type === 'hmr-before-update') {
      if (
        !Array.isArray(source.targets) ||
        source.targets.length > updateTargets.length ||
        !source.targets.every(
          (target) => typeof target === 'string' && updateTargets.includes(target),
        )
      )
        throw new Error('启动追踪更新目标无效');
      if (
        typeof source.count !== 'number' ||
        !Number.isSafeInteger(source.count) ||
        source.count < 0
      )
        throw new Error('启动追踪更新数量无效');
      event.targets = [...source.targets];
      event.count = source.count;
    } else if (type === 'visibility') category('state');
    else if (!emptyEvents.has(type)) throw new Error('启动追踪事件未注册');
    // 所有分支均完成字段白名单和取值验证，此处才收窄为共享的事件和类型。
    return {
      at: entry.at,
      pageStartedAt: timestamp(entry.pageStartedAt),
      event: event as StartupTraceEvent,
    };
  });
  return { pageStartedAt: timestamp(snapshot.pageStartedAt), entries };
}

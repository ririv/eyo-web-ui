import { savedExecutionEnvironmentId } from './executionEnvironment';

const EXECUTION_ENVIRONMENT_SELECTIONS_STORAGE_KEY = 'infinity.threadExecutionTargets';

export type ExecutionEnvironmentReconnect =
  | { type: 'platformProvider'; providerId: string }
  | { type: 'manual' };

/**
 * 用户选择使用哪个执行环境的意图，与是否已经连接无关。
 *
 * 这里刻意不保存 cwd 与 workspace roots：那两个字段只有连接成功后才能从远端拿到，
 * 把它们放进持久结构会倒逼「必须先连接才能选中」。真正的连接推迟到
 * prepareExecutionEnvironment，也就是发起会话或提交一轮输入的时刻。
 */
export type ExecutionEnvironmentSelection = {
  environmentId: string;
  displayName: string;
  reconnect: ExecutionEnvironmentReconnect;
};

/** 待应用与已提交分开保存，重启不能把未执行的切换当成已生效。 */
export type ThreadExecutionSelection =
  | { type: 'pending'; selection: ExecutionEnvironmentSelection | null }
  | { type: 'applied'; selection: ExecutionEnvironmentSelection | null };

export type ExecutionEnvironmentSelectionsSnapshot = {
  nextThread: ExecutionEnvironmentSelection | null;
  threads: Record<string, ThreadExecutionSelection>;
};

export type ExecutionEnvironmentSelectionRepository = {
  read(): ExecutionEnvironmentSelectionsSnapshot;
  write(snapshot: ExecutionEnvironmentSelectionsSnapshot): void;
};

function emptySnapshot(): ExecutionEnvironmentSelectionsSnapshot {
  return { nextThread: null, threads: {} };
}

function assertNonEmptyString(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`执行环境选择的 ${field} 无效`);
  }
}

function parseReconnect(value: unknown): ExecutionEnvironmentReconnect {
  if (!value || typeof value !== 'object' || !('type' in value)) {
    throw new TypeError('执行环境选择的 reconnect 无效');
  }
  if (value.type === 'manual') return { type: 'manual' };
  if (value.type === 'platformProvider' && 'providerId' in value) {
    assertNonEmptyString(value.providerId, 'providerId');
    return { type: 'platformProvider', providerId: savedExecutionEnvironmentId(value.providerId) };
  }
  throw new TypeError('执行环境选择的 reconnect 无效');
}

/**
 * 解析并收窄为选择意图。
 *
 * 这里显式重建对象而不是原样返回，保证连接期字段（cwd 等）即便出现在存储里也不会流回运行时。
 */
function parseSelection(value: unknown): ExecutionEnvironmentSelection {
  if (!value || typeof value !== 'object') {
    throw new TypeError('执行环境选择格式无效');
  }
  if (!('environmentId' in value)) throw new TypeError('执行环境选择缺少 environmentId');
  assertNonEmptyString(value.environmentId, 'environmentId');
  if (!('displayName' in value)) throw new TypeError('执行环境选择缺少 displayName');
  assertNonEmptyString(value.displayName, 'displayName');
  if (!('reconnect' in value)) throw new TypeError('执行环境选择缺少 reconnect');
  return {
    environmentId: savedExecutionEnvironmentId(value.environmentId),
    displayName: value.displayName,
    reconnect: parseReconnect(value.reconnect),
  };
}

function parseSnapshot(raw: string | null): ExecutionEnvironmentSelectionsSnapshot {
  if (raw === null) return emptySnapshot();
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object') {
    throw new TypeError('执行环境选择存储格式无效');
  }
  if (!('nextThread' in value) || !('threads' in value)) {
    throw new TypeError('执行环境选择存储字段不完整');
  }
  if (!value.threads || typeof value.threads !== 'object' || Array.isArray(value.threads)) {
    throw new TypeError('执行环境线程选择格式无效');
  }
  const threads: Record<string, ThreadExecutionSelection> = {};
  Object.entries(value.threads).forEach(([threadId, selection]) => {
    assertNonEmptyString(threadId, 'threadId');
    if (
      !selection ||
      typeof selection !== 'object' ||
      !('type' in selection) ||
      (selection.type !== 'pending' && selection.type !== 'applied') ||
      !('selection' in selection)
    ) {
      throw new TypeError('执行环境线程状态无效');
    }
    threads[threadId] = {
      type: selection.type,
      selection: selection.selection === null ? null : parseSelection(selection.selection),
    };
  });
  return {
    nextThread: value.nextThread === null ? null : parseSelection(value.nextThread),
    threads,
  };
}

/** 将会话与执行环境的显式选择保存到 WebView 持久存储。 */
export function createExecutionEnvironmentSelectionRepository(
  storage: Storage,
): ExecutionEnvironmentSelectionRepository {
  return {
    read() {
      return parseSnapshot(storage.getItem(EXECUTION_ENVIRONMENT_SELECTIONS_STORAGE_KEY));
    },
    write(snapshot) {
      storage.setItem(EXECUTION_ENVIRONMENT_SELECTIONS_STORAGE_KEY, JSON.stringify(snapshot));
    },
  };
}

/** 仅供不需要跨生命周期状态的逻辑测试使用。 */
export function createVolatileExecutionEnvironmentSelectionRepository(): ExecutionEnvironmentSelectionRepository {
  let snapshot = emptySnapshot();
  return {
    read: () => structuredClone(snapshot),
    write(next) {
      snapshot = structuredClone(next);
    },
  };
}

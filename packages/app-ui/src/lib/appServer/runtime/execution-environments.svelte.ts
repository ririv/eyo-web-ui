import type {
  ExecutionEnvironmentSelection,
  ExecutionEnvironmentSelectionRepository,
  ThreadExecutionSelection,
} from '$lib/executionProviders/executionEnvironmentSelectionRepository';

export type ExecutionEnvironmentDestination =
  | { type: 'thread'; threadId: string }
  | { type: 'nextThread' };

/**
 * 收窄为选择意图，丢弃调用方可能携带的连接期字段（如 cwd）。
 *
 * 调用方经常直接把运行时 binding 传进来，binding 是 selection 的超集，
 * 结构上兼容但会把只在本次连接有效的字段写进持久存储。
 */
function toSelection(value: ExecutionEnvironmentSelection): ExecutionEnvironmentSelection {
  return {
    environmentId: value.environmentId,
    displayName: value.displayName,
    reconnect: value.reconnect,
  };
}

/** 保存由用户显式选择并附着到 thread 的执行环境。 */
export function createExecutionEnvironmentSelections(
  repository: ExecutionEnvironmentSelectionRepository,
) {
  const saved = repository.read();
  // 旧草稿的 Provider 选择不再是新会话目标；已创建会话的目录和绑定不变。
  if (saved.nextThread?.reconnect.type === 'platformProvider') {
    saved.nextThread = null;
    repository.write(saved);
  }
  let snapshot = $state.raw(saved);

  function write(next: typeof snapshot) {
    repository.write(next);
    snapshot = next;
  }

  return {
    threadState(threadId: string): ThreadExecutionSelection | { type: 'unknown' } {
      return snapshot.threads[threadId] ?? { type: 'unknown' as const };
    },

    applied(threadId: string, selection: ExecutionEnvironmentSelection | null) {
      // 发送期间可能又切换了选择；只确认同一份选择，不覆盖较新的意图。
      const current = snapshot.threads[threadId]?.selection ?? null;
      if (current?.environmentId !== selection?.environmentId) return;
      write({
        ...snapshot,
        threads: {
          ...snapshot.threads,
          [threadId]: {
            type: 'applied',
            selection: selection ? toSelection(selection) : null,
          },
        },
      });
    },

    forget(threadId: string) {
      const { [threadId]: _removed, ...threads } = snapshot.threads;
      write({ ...snapshot, threads });
    },

    select(destination: ExecutionEnvironmentDestination, selection: ExecutionEnvironmentSelection) {
      const next = toSelection(selection);
      if (destination.type === 'thread') {
        const current = snapshot.threads[destination.threadId];
        if (current?.type === 'applied' && current.selection?.environmentId === next.environmentId)
          return;
        write({
          ...snapshot,
          threads: {
            ...snapshot.threads,
            [destination.threadId]: { type: 'pending', selection: next },
          },
        });
        return;
      }
      write({ ...snapshot, nextThread: next });
    },

    clear(destination: ExecutionEnvironmentDestination) {
      if (destination.type === 'thread') {
        const current = snapshot.threads[destination.threadId];
        if (current?.type === 'applied' && current.selection === null) return;
        write({
          ...snapshot,
          threads: {
            ...snapshot.threads,
            [destination.threadId]: { type: 'pending', selection: null },
          },
        });
        return;
      }
      write({ ...snapshot, nextThread: null });
    },

    selected(destination: ExecutionEnvironmentDestination): ExecutionEnvironmentSelection | null {
      return destination.type === 'thread'
        ? (snapshot.threads[destination.threadId]?.selection ?? null)
        : snapshot.nextThread;
    },

    forThread(threadId: string): ExecutionEnvironmentSelection | null {
      return snapshot.threads[threadId]?.selection ?? null;
    },

    forNextThread(): ExecutionEnvironmentSelection | null {
      return snapshot.nextThread;
    },

    /**
     * 把「下一条会话」的选择应用到刚创建出来的 thread 上。
     *
     * 下一条会话的选择不在这里清空：它就是用户上一次的选择，新会话默认沿用，
     * 省得每开一个会话都要重新选一遍。
     */
    bindNextThread(threadId: string, selection: ExecutionEnvironmentSelection) {
      write({
        ...snapshot,
        threads: {
          ...snapshot.threads,
          [threadId]: { type: 'applied', selection: toSelection(selection) },
        },
      });
    },
  };
}

export type ExecutionEnvironmentSelections = ReturnType<
  typeof createExecutionEnvironmentSelections
>;

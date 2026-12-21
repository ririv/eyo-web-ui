import { savedExecutionEnvironmentId } from './executionEnvironment';

/** 执行目录意图，不代表目标侧目录当前仍然存在；实际访问结果由目标执行器返回。 */
export type ThreadExecutionWorkspace = { environmentId: string; cwd: string };

const KEY = 'infinity.threadExecutionWorkspaces';

export function createThreadExecutionWorkspaceRepository(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
) {
  function read(): Record<string, ThreadExecutionWorkspace> {
    const raw = storage.getItem(KEY);
    if (raw === null) return {};
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new TypeError('执行目录存储格式无效');
    return Object.fromEntries(
      Object.entries(value).map(([id, entry]) => {
        if (
          !id ||
          !entry ||
          typeof entry !== 'object' ||
          typeof entry.environmentId !== 'string' ||
          !entry.environmentId ||
          typeof entry.cwd !== 'string' ||
          !entry.cwd
        )
          throw new TypeError('执行目录记录无效');
        return [id, { environmentId: savedExecutionEnvironmentId(entry.environmentId), cwd: entry.cwd }];
      }),
    );
  }
  return {
    get(threadId: string): ThreadExecutionWorkspace | null {
      const entries = read();
      return Object.hasOwn(entries, threadId) ? entries[threadId] : null;
    },
    set(threadId: string, workspace: ThreadExecutionWorkspace) {
      storage.setItem(KEY, JSON.stringify({ ...read(), [threadId]: workspace }));
    },
    remove(threadId: string) {
      const entries = read();
      delete entries[threadId];
      storage.setItem(KEY, JSON.stringify(entries));
    },
  };
}

export type ThreadExecutionWorkspaceRepository = ReturnType<
  typeof createThreadExecutionWorkspaceRepository
>;

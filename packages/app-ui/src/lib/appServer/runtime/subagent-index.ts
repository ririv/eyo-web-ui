import type { AppServerThread, AppServerThreadListResponse } from '@ririv/codex-api';
import type { SessionListItem } from '$lib/types';

type IndexHost = {
  rpc: <T>(method: string, params: Record<string, unknown>) => Promise<T>;
  find: (id: string) => SessionListItem | undefined;
  insert: (threads: AppServerThread[]) => void;
  readLiveState: (id: string) => Promise<unknown>;
};

function hasAgentTaskPath(thread: AppServerThread): boolean {
  const source = thread.source;
  return typeof source === 'object' && 'subAgent' in source &&
    typeof source.subAgent === 'object' && 'thread_spawn' in source.subAgent &&
    source.subAgent.thread_spawn.agent_path !== null;
}

/** Resolve live spawns and persisted descendants through the same session index. */
export function createSubagentIndex(host: IndexHost) {
  const reads = new Map<string, Promise<AppServerThread>>();
  const live = new Map<string, Promise<void>>();
  const history = new Map<string, Promise<void>>();

  function read(id: string) {
    const active = reads.get(id);
    if (active) return active;
    const pending = host.rpc<{ thread: AppServerThread }>('thread/read', {
      threadId: id, includeTurns: false,
    }).then(({ thread }) => thread).finally(() => reads.delete(id));
    reads.set(id, pending);
    return pending;
  }

  async function missingAncestors(id: string, seen: Set<string>): Promise<AppServerThread[]> {
    if (seen.has(id)) throw new Error('子 Agent 会话关系存在循环');
    if (host.find(id)) return [];
    seen.add(id);
    const thread = await read(id);
    if (thread.parentThreadId !== null && !hasAgentTaskPath(thread))
      throw new Error('当前会话不是 V2 子 Agent');
    const parents = thread.parentThreadId === null
      ? [] : await missingAncestors(thread.parentThreadId, seen);
    return [...parents, thread];
  }

  async function ensure(threadId: string): Promise<void> {
    host.insert(await missingAncestors(threadId, new Set()));
  }

  function ancestors(threadId: string): string[] {
    const result: string[] = [];
    const seen = new Set([threadId]);
    let current = host.find(threadId);
    while (current && current.parentThreadId !== null) {
      const parentId = current.parentThreadId;
      if (seen.has(parentId)) throw new Error('子 Agent 会话关系存在循环');
      seen.add(parentId);
      result.push(parentId);
      current = host.find(parentId);
      if (!current) throw new Error('子 Agent 会话索引缺少父线程');
    }
    return result.reverse();
  }

  function discover(parentId: string, id: string): Promise<void> {
    const existing = live.get(id);
    if (existing) return existing;
    if (host.find(id)) return Promise.resolve();
    const pending = (async () => {
      const thread = await read(id);
      if (thread.parentThreadId !== parentId)
        throw new Error('子 Agent 创建活动与线程的直接父会话不一致');
      if (!hasAgentTaskPath(thread)) throw new Error('创建活动缺少 V2 子 Agent 任务路径');
      const ancestors = await missingAncestors(parentId, new Set([id]));
      host.insert([...ancestors, thread]);
      // 子线程可能先于父线程收到创建活动开始运行，补齐入索引前的轮次与待办。
      await Promise.all([
        ...ancestors.filter(hasAgentTaskPath).map(({ id }) => host.readLiveState(id)),
        host.readLiveState(id),
      ]);
    })().finally(() => live.delete(id));
    live.set(id, pending);
    return pending;
  }

  function refresh(threadId: string): Promise<void> {
    let root = host.find(threadId);
    const seen = new Set<string>();
    while (root?.parentThreadId != null) {
      if (seen.has(root.threadId)) throw new Error('子 Agent 会话关系存在循环');
      seen.add(root.threadId);
      root = host.find(root.parentThreadId);
    }
    if (!root) return Promise.resolve();
    const rootId = root.threadId;
    const existing = history.get(rootId);
    if (existing) return existing;
    const pending = (async () => {
      const threads = new Map<string, AppServerThread>();
      let cursor: string | null = null;
      do {
        const page: AppServerThreadListResponse = await host.rpc('thread/list', {
          ancestorThreadId: rootId, cursor, limit: 100, archived: false, useStateDbOnly: true,
        });
        for (const thread of page.data) {
          if (hasAgentTaskPath(thread)) threads.set(thread.id, thread);
        }
        cursor = page.nextCursor;
      } while (cursor !== null);

      if (!host.find(rootId)) return;
      // 中间节点可能已归档。只挂入能沿真实父链连回当前根的可见后代。
      host.insert([...threads.values()].filter((thread) => {
        let parent = thread.parentThreadId;
        const seen = new Set([thread.id]);
        while (parent !== null) {
          if (parent === rootId) return true;
          if (seen.has(parent)) throw new Error('子 Agent 会话关系存在循环');
          seen.add(parent);
          parent = threads.get(parent)?.parentThreadId ?? null;
        }
        return false;
      }));
    })().finally(() => history.delete(rootId));
    history.set(rootId, pending);
    return pending;
  }

  return { ancestors, discover, ensure, refresh };
}

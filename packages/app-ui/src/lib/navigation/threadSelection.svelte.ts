export type ThreadSelectionSource = 'web' | 'android';

/** 当前页面的选中会话。请求版本只用于阻止迟到的异步操作改变页面。 */
export function createThreadSelection() {
  let activeThreadId = $state<string | null>(null);
  let version = 0;
  let pendingThreadId: string | null = null;
  const listeners = new Set<(threadId: string | null, source: ThreadSelectionSource) => void>();

  function set(threadId: string | null, source: ThreadSelectionSource) {
    if (activeThreadId === threadId) return;
    activeThreadId = threadId;
    listeners.forEach((listen) => listen(threadId, source));
  }

  return {
    get activeThreadId() { return activeThreadId; },
    subscribe(listener: (threadId: string | null, source: ThreadSelectionSource) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    begin(threadId: string | null = null, source: ThreadSelectionSource = 'web') {
      const request = ++version;
      pendingThreadId = threadId;
      return {
        isCurrent: () => version === request,
        select(threadId: string) {
          if (version !== request) return;
          pendingThreadId = threadId;
          set(threadId, source);
        },
      };
    },
    openDraft(source: ThreadSelectionSource = 'web') {
      version++;
      pendingThreadId = null;
      set(null, source);
    },
    forget(threadId: string) {
      if (pendingThreadId === threadId) {
        version++;
        pendingThreadId = null;
      }
      if (activeThreadId === threadId) {
        // 删除当前项不应取消另一个正在加载的会话。
        set(null, 'web');
      }
    },
  };
}

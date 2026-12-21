const listeners = new Set<(threadId: string) => void>();

export function subscribeModelSelection(listener: (threadId: string) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 通知只使线程快照失效，不在网页维护另一份待执行的切换任务。 */
export function publishModelSelectionChanged(threadId: string) {
  for (const listener of listeners) listener(threadId);
}

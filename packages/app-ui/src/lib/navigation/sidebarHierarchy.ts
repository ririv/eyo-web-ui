import type { SessionListItem } from '../types';

/** 侧栏只列一级会话；子会话仅用于定位所属一级会话。 */
export function sidebarHierarchy(items: SessionListItem[]) {
  const byId = new Map(items.map((item) => [item.threadId, item]));
  const roots = items.filter((item) => item.parentThreadId === null);

  function rootIdFor(id: string | null): string | null {
    const seen = new Set<string>();
    let item = id === null ? undefined : byId.get(id);
    while (item) {
      if (item.parentThreadId === null) return item.threadId;
      if (seen.has(item.threadId)) throw new Error('会话父子关系存在循环');
      seen.add(item.threadId);
      item = byId.get(item.parentThreadId);
    }
    return null;
  }

  return { roots, rootIdFor };
}

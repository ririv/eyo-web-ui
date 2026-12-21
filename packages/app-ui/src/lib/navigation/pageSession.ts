import { PAGE_SESSION_STORAGE_KEY } from '$lib/storageKeys';

/** 当前页面会话是展示状态，不包含执行环境、待发送消息或工具请求。 */
export function createPageSession(storage: Storage, scope: string) {
  const key = `${PAGE_SESSION_STORAGE_KEY}:${scope}`;
  let selected = storage.getItem(key);
  return {
    read(): string | null {
      return selected;
    },
    write(threadId: string | null) {
      // 流式状态会反复发布，当前会话没变时不碰同步存储。
      if (threadId === selected) return;
      if (threadId === null) storage.removeItem(key);
      else storage.setItem(key, threadId);
      selected = threadId;
    },
  };
}

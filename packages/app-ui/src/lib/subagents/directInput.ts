import type { SessionListItem } from '$lib/types';

/** 已加载时以 app-server 能力为准；未加载的 V2 子线程不开放输入。 */
export function allowsDirectInput(thread: SessionListItem): boolean {
  return thread.canAcceptDirectInput ?? thread.parentThreadId === null;
}

import { getContext, setContext } from 'svelte';
import { ChatRenderItemType, type ChatRenderItem } from '../../model/index.js';

const EVENT_ACTIVITY = Symbol('agent-event-activity');

function isEventRunning(item: ChatRenderItem): boolean {
  switch (item.type) {
    // 这三类不是普通工具调用，分别由正文流、Hook 和审批事件维护自己的阶段。
    case ChatRenderItemType.Reasoning:
      return item.data.isStreaming;
    case ChatRenderItemType.HookRun:
      return item.data.status === 'running';
    case ChatRenderItemType.GuardianReview:
      return item.data.status === 'inProgress';
    default:
      return item.activity === 'running';
  }
}

/** 每个事件只提供一次运行状态，事件行及标题读取同一份状态。 */
export function provideAgentEventActivity(read: () => ChatRenderItem): void {
  setContext(EVENT_ACTIVITY, () => isEventRunning(read()));
}

export function useAgentEventRunning(): () => boolean {
  const read = getContext<(() => boolean) | undefined>(EVENT_ACTIVITY);
  return () => read?.() === true;
}

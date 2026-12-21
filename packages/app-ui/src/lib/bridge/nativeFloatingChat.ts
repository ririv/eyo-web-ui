import { callNativeUiHost } from '$lib/appServer/runtime/dispatcher';
export type FloatingChatEvent = { surfaceId: string } & (
  | { type: 'panel'; requestId: number; panel: 'icon' | 'composer' | 'currentTurn' }
  | { type: 'returnChat' }
  | { type: 'newConversation' }
  | { type: 'fileFeedback'; threadId: string }
  | { type: 'selectConversation'; threadId: string }
);
const subscribers = new Map<string, (event: FloatingChatEvent) => void>();
export function applyFloatingChatEvent(params: Record<string, unknown>) {
  if (typeof params.surfaceId !== 'string') throw new Error('浮窗事件缺少实例标识');
  subscribers.get(params.surfaceId)?.(params as FloatingChatEvent);
}
export function subscribeFloatingChat(id: string, listener: (event: FloatingChatEvent) => void) {
  subscribers.set(id, listener);
  return () => {
    subscribers.delete(id);
  };
}
export function floatingChatRpc(params: Record<string, unknown>) {
  return callNativeUiHost('i-platform/floatingChat', params);
}

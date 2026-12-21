import type { AgentViewportPanel } from '$lib/viewport/agentViewport.svelte';
import { callNativeUiHost } from '$lib/appServer/runtime/dispatcher';

type Presentation =
  | { type: 'closed' }
  | {
      type: 'open';
      requestId: number;
      conversation: FloatingConversation;
      panel: AgentViewportPanel;
      background: boolean;
    };
export type FloatingConversation = { type: 'unselected' } | { type: 'thread'; threadId: string };
export type DisplayedConversation = { revision: number; conversation: FloatingConversation };

export function parseDisplayedConversation(value: unknown): DisplayedConversation {
  if (!value || typeof value !== 'object') throw new Error('当前会话快照无效');
  const { revision, conversation } = value as Record<string, unknown>;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
    throw new Error('当前会话版本无效');
  return { revision, conversation: parseFloatingConversation(conversation) };
}
export function floatingConversationFor(threadId: string | null): FloatingConversation {
  return threadId === null ? { type: 'unselected' } : { type: 'thread', threadId };
}
export function parseFloatingConversation(value: unknown): FloatingConversation {
  if (!value || typeof value !== 'object') throw new Error('悬浮会话选择无效');
  const selection = value as Record<string, unknown>;
  if (selection.type === 'unselected') return { type: 'unselected' };
  if (selection.type === 'thread' && typeof selection.threadId === 'string' && selection.threadId)
    return { type: 'thread', threadId: selection.threadId };
  throw new Error('悬浮会话选择无效');
}
export class PhoneFloatingStore {
  private conversationListeners = new Set<(snapshot: DisplayedConversation, show: boolean) => void>();
  subscribeConversation(listener: (snapshot: DisplayedConversation, show: boolean) => void) {
    this.conversationListeners.add(listener);
    return () => { this.conversationListeners.delete(listener); };
  }
  state = $state<Presentation>({ type: 'closed' });
  preference = $state<
    { type: 'unavailable' } | { type: 'available'; enabled: boolean; permissionGranted: boolean }
  >({ type: 'unavailable' });
  apply(params: Record<string, unknown>) {
    if (params.action === 'conversationChanged' || params.action === 'showConversation') {
      const snapshot = parseDisplayedConversation(params);
      this.conversationListeners.forEach((listen) => listen(snapshot, params.action === 'showConversation'));
      return;
    }
    if (params.action === 'preference') {
      if (typeof params.enabled !== 'boolean' || typeof params.permissionGranted !== 'boolean')
        throw new Error('悬浮助手偏好无效');
      this.preference = {
        type: 'available',
        enabled: params.enabled,
        permissionGranted: params.permissionGranted,
      };
      return;
    }
    const { requestId } = params;
    if (typeof requestId !== 'number' || !Number.isSafeInteger(requestId) || requestId <= 0)
      throw new Error('主屏悬浮请求缺少有效标识');
    if (params.action === 'close') {
      this.close(requestId);
      return;
    }
    if (params.action === 'switch') {
      // 同一呈现内换会话：保留请求身份，原生窗口和前台服务不重建。
      if (this.state.type !== 'open' || this.state.requestId !== requestId)
        throw new Error('主屏悬浮请求已关闭');
      this.state = { ...this.state, conversation: parseFloatingConversation(params.conversation) };
      return;
    }
    if (params.action !== 'open') throw new Error('主屏悬浮请求无效');
    if (typeof params.background !== 'boolean') throw new Error('悬浮助手缺少呈现方式');
    if (params.panel !== 'icon' && params.panel !== 'composer') throw new Error('悬浮助手面板无效');
    this.state = {
      type: 'open',
      requestId,
      conversation: parseFloatingConversation(params.conversation),
      panel: params.panel,
      background: params.background,
    };
  }
  close(requestId: number) {
    if (this.state.type === 'open' && this.state.requestId === requestId)
      this.state = { type: 'closed' };
  }
  setPanel(requestId: number, panel: AgentViewportPanel) {
    if (this.state.type !== 'open' || this.state.requestId !== requestId)
      throw new Error('主屏悬浮请求已关闭');
    this.state = { ...this.state, panel };
  }
}
export const phoneFloating = new PhoneFloatingStore();
export function floatingAssistantRpc<T = unknown>(params: Record<string, unknown>) {
  return callNativeUiHost<T>('i-platform/floatingAssistant', params);
}

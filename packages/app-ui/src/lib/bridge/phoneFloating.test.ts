import { expect, it, vi } from 'vitest';
const call = vi.hoisted(() => vi.fn());
vi.mock('$lib/appServer/runtime/dispatcher', () => ({ callNativeUiHost: call }));
import {
  PhoneFloatingStore,
  floatingAssistantRpc,
} from './phoneFloating.svelte';

it('主屏悬浮不创建副屏工作区，面板更新保持请求身份', () => {
  const store = new PhoneFloatingStore();
  store.apply({
    action: 'open',
    requestId: 1,
    conversation: { type: 'thread', threadId: 'chat' },
    background: true,
    panel: 'icon',
  });
  store.setPanel(1, 'icon');
  expect(store.state).toEqual({
    type: 'open',
    requestId: 1,
    conversation: { type: 'thread', threadId: 'chat' },
    panel: 'icon',
    background: true,
  });
  store.apply({ action: 'close', requestId: 1 });
  expect(store.state).toEqual({ type: 'closed' });
});
it('旧关闭通知不能清除新请求，过期面板操作明确失败', () => {
  const store = new PhoneFloatingStore();
  store.apply({
    action: 'open',
    requestId: 1,
    conversation: { type: 'thread', threadId: 'first' },
    background: true,
    panel: 'icon',
  });
  store.apply({
    action: 'open',
    requestId: 2,
    conversation: { type: 'thread', threadId: 'second' },
    background: false,
    panel: 'composer',
  });
  store.close(1);
  expect(store.state.type).toBe('open');
  expect(() => store.setPanel(1, 'icon')).toThrow('已关闭');
});
it('用户显示偏好独立于聊天呈现，关闭窗口不能自动重新启用', () => {
  const store = new PhoneFloatingStore();
  store.apply({ action: 'preference', enabled: false, permissionGranted: true });
  store.apply({
    action: 'open',
    requestId: 3,
    conversation: { type: 'unselected' },
    background: false,
    panel: 'icon',
  });
  expect(store.preference).toEqual({ type: 'available', enabled: false, permissionGranted: true });
  store.close(3);
  expect(store.preference).toEqual({ type: 'available', enabled: false, permissionGranted: true });
  floatingAssistantRpc({ action: 'disable' });
  expect(call).toHaveBeenLastCalledWith('i-platform/floatingAssistant', { action: 'disable' });
});
it('未选会话也能开启助手，不创建占位会话', () => {
  const store = new PhoneFloatingStore();
  store.apply({
    action: 'open',
    requestId: 4,
    conversation: { type: 'unselected' },
    background: false,
    panel: 'icon',
  });
  expect(store.state).toEqual({
    type: 'open',
    requestId: 4,
    conversation: { type: 'unselected' },
    panel: 'icon',
    background: false,
  });
});
it('在助手内切换会话保持请求身份与面板，不重新开启', () => {
  const store = new PhoneFloatingStore();
  store.apply({
    action: 'open',
    requestId: 5,
    conversation: { type: 'unselected' },
    background: false,
    panel: 'composer',
  });
  store.apply({
    action: 'switch',
    requestId: 5,
    conversation: { type: 'thread', threadId: 'next' },
  });
  expect(store.state).toEqual({
    type: 'open',
    requestId: 5,
    conversation: { type: 'thread', threadId: 'next' },
    panel: 'composer',
    background: false,
  });
  expect(() =>
    store.apply({ action: 'switch', requestId: 4, conversation: { type: 'unselected' } }),
  ).toThrow('已关闭');
});
it('原生窗口交回会话路由，不创建网页浮窗', () => {
  const store = new PhoneFloatingStore();
  const listener = vi.fn();
  const unsubscribe = store.subscribeConversation(listener);
  const selection = { revision: 2, conversation: { type: 'thread', threadId: 'next' } };
  store.apply({ action: 'conversationChanged', ...selection });
  expect(listener).toHaveBeenLastCalledWith(selection, false);
  store.apply({ action: 'showConversation', ...selection });
  expect(listener).toHaveBeenLastCalledWith(selection, true);
  unsubscribe();
  store.apply({ action: 'conversationChanged', ...selection });
  expect(listener).toHaveBeenCalledTimes(2);
  expect(store.state).toEqual({ type: 'closed' });
  floatingAssistantRpc({ action: 'readConversation' });
  expect(call).toHaveBeenCalledWith('i-platform/floatingAssistant', { action: 'readConversation' });
});

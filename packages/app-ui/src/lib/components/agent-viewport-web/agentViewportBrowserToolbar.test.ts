// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import { agentViewportMockSurface } from '$lib/viewport/agentViewportMock';
import AgentViewportBrowserToolbar from './AgentViewportBrowserToolbar.svelte';
const errorMessage = vi.hoisted(() => vi.fn());
vi.mock('$lib/stores/sharedMessageStore.svelte', () => ({
  sharedMessageStore: { error: errorMessage },
}));
let component: ReturnType<typeof mount>;
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(async () => {
  if (component) await unmount(component);
  document.body.replaceChildren();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function render(expanded = true) {
  const rpc = vi.fn().mockResolvedValue(null);
  const state = writable({ ...agentViewportMockSurface }),
    current = fromStore(state);
  component = mount(AgentViewportBrowserToolbar, {
    target: document.body,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
    props: {
      threadId: 'browser-thread',
      onRegionLayoutChange: vi.fn(),
      get surface() {
        return current.current;
      },
    },
  });
  flushSync();
  const input = document.querySelector('input')!;
  const button = (label: string) =>
    document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  if (expanded) {
    button(m.agent_viewport_browser_toolbar_expand()).click();
    flushSync();
  }
  const update = (change: Partial<typeof agentViewportMockSurface>) => {
    state.update((value) => ({ ...value, ...change }));
    flushSync();
  };
  const edit = (text: string) => {
    input.focus();
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
  };
  const submit = async () => {
    document
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await Promise.resolve();
    flushSync();
  };
  return { rpc, input, button, update, edit, submit };
}
it('默认贴边收起，展开与把柄收起恢复原来的悬浮交互', () => {
  const { input, button } = render(false);
  expect(document.querySelector('nav')?.getAttribute('aria-hidden')).toBe('true');
  button(m.agent_viewport_browser_toolbar_expand()).click();
  flushSync();
  expect(document.querySelector('nav')?.getAttribute('aria-hidden')).toBe('false');
  button(m.agent_viewport_browser_toolbar_handle()).click();
  flushSync();
  expect(document.querySelector('nav')?.getAttribute('aria-hidden')).toBe('true');
  expect(input.value).toBe(agentViewportMockSurface.url);
});
it('禁用的前进不发送命令，后退使用当前会话', () => {
  const { rpc, button } = render();
  button(m.agent_viewport_browser_forward()).click();
  expect(rpc).not.toHaveBeenCalled();
  button(m.agent_viewport_browser_back()).click();
  expect(rpc).toHaveBeenCalledWith('i-platform/workspace/browser/command', {
    threadId: 'browser-thread',
    command: 'back',
  });
});
it('浏览器更新不能覆盖地址草稿，失焦后恢复跟随当前 URL', () => {
  const { input, edit, update } = render();
  edit('https://draft.example');
  update({ url: 'https://example.com/redirect' });
  expect(input.value).toBe('https://draft.example');
  input.blur();
  flushSync();
  expect(input.value).toBe('https://example.com/redirect');
});
it('只提交非空且去除首尾空白的地址', async () => {
  const { rpc, edit, submit } = render();
  edit('  ');
  await submit();
  expect(rpc).not.toHaveBeenCalled();
  edit(' https://example.com/new ');
  await submit();
  expect(rpc).toHaveBeenCalledWith('i-platform/workspace/browser/command', {
    threadId: 'browser-thread',
    command: 'navigate',
    address: 'https://example.com/new',
  });
});
it('加载状态切换刷新与停止命令', () => {
  const { rpc, button, update } = render();
  button(m.agent_viewport_browser_reload()).click();
  expect(rpc).toHaveBeenLastCalledWith('i-platform/workspace/browser/command', {
    threadId: 'browser-thread',
    command: 'reload',
  });
  update({ loading: true });
  button(m.agent_viewport_browser_stop()).click();
  expect(rpc).toHaveBeenLastCalledWith('i-platform/workspace/browser/command', {
    threadId: 'browser-thread',
    command: 'stop',
  });
});
it('命令失败保留草稿，用既有提示而不撑开悬浮栏', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { rpc, edit, input, submit } = render();
  rpc.mockRejectedValueOnce(new Error('unavailable'));
  edit('https://draft.example');
  await submit();
  expect(errorMessage).toHaveBeenCalledWith(m.agent_viewport_browser_command_failed());
  expect(input.value).toBe('https://draft.example');
  expect(document.querySelector('nav [role="status"]')).toBeNull();
});

// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import type { AgentViewportSurface } from '$lib/viewport/agentViewport.svelte';
import { agentViewportMockSurface } from '$lib/viewport/agentViewportMock';
import * as m from '$lib/paraglide/messages.js';
import AgentViewportOverlay from './AgentViewportOverlay.svelte';

let component: ReturnType<typeof mount> | undefined;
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
  component = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function render(surface: AgentViewportSurface) {
  const rpc = vi.fn().mockResolvedValue(null);
  component = mount(AgentViewportOverlay, {
    target: document.body,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
    props: { threadId: 'preview-thread', session: null, sessions: {}, panel: 'composer', surface },
  });
  flushSync();
  return rpc;
}

it('Web 浏览器预览挂载地址栏，并沿用当前会话导航命令', () => {
  const rpc = render(agentViewportMockSurface);
  document
    .querySelector<HTMLButtonElement>(
      `button[aria-label="${m.agent_viewport_browser_toolbar_expand()}"]`,
    )!
    .click();
  flushSync();
  expect(document.querySelector('input')?.value).toBe(agentViewportMockSurface.url);
  document
    .querySelector<HTMLButtonElement>(`button[aria-label="${m.agent_viewport_browser_back()}"]`)!
    .click();
  expect(rpc).toHaveBeenCalledWith('i-platform/workspace/browser/command', {
    threadId: 'preview-thread',
    command: 'back',
  });
});

it.each(['wayland', 'android'] as const)('%s 预览不挂载浏览器地址栏', (type) => {
  render({ type, title: '副屏' });
  expect(document.querySelector('.agent-viewport-browser-toolbar')).toBeNull();
});

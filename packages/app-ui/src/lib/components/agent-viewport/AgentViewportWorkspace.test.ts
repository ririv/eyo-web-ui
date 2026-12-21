// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { agentViewportMockSurface } from '$lib/viewport/agentViewportMock';
import AgentViewportWorkspace from './AgentViewportWorkspace.svelte';
import * as m from '$lib/paraglide/messages.js';
import { projectConversationStatuses } from '$lib/navigation/conversationStatuses.svelte';
let component: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  document.body.replaceChildren();
});
it('真实宿主无原生能力时不创建旧 Web 地址栏、卡片或输入框', () => {
  component = mount(AgentViewportWorkspace, {
    target: document.body,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc: vi.fn() }]]),
    props: {
      renderer: { type: 'unsupported' },
      threadId: 'thread',
      session: null,
      sessions: {},
      sessionOverview: {},
      conversationStatuses: projectConversationStatuses({}, new Set()),
      panel: 'currentTurn',
      surface: agentViewportMockSurface,
      onNewConversation: vi.fn(),
    },
  });
  flushSync();
  expect(document.querySelector('[role="alert"]')?.textContent).toBe(
    m.agent_viewport_ui_unavailable(),
  );
  expect(document.querySelector('.agent-viewport-overlay-root')).toBeNull();
  expect(document.querySelector('textarea')).toBeNull();
  expect(document.querySelector('.agent-viewport-browser-toolbar')).toBeNull();
});

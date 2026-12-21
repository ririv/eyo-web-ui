// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { agentUiHostContext, ChatRenderItemType } from '@ririv/agent-ui';
import { createMockSession } from '$lib/bridge/mock/fixtures/session';
import AgentViewportTurnBody from './AgentViewportTurnBody.svelte';

let component: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  document.body.replaceChildren();
});

it.each([false, true])('已有正文的副屏聊天可渲染，运行状态为 %s', (running) => {
  const session = createMockSession(
    'viewport-thread',
    '副屏测试',
    '2026-01-01T00:00:00Z',
    [
      {
        type: ChatRenderItemType.UserMessage,
        data: {
          id: 'user',
          content: '打开副屏',
          turnStartedAtMs: 1,
        },
      },
      {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: 'agent',
          content: '正在显示应用',
          isStreaming: running,
          phase: 'final_answer',
          turnCompletedAtMs: running ? null : 1001,
          turnDurationMs: running ? null : 1000,
        },
      },
    ],
    undefined,
    { type: 'root' },
    { type: 'none' },
  );
  session.agentTurnRunning = running;
  component = mount(AgentViewportTurnBody, {
    target: document.body,
    context: agentUiHostContext({
      openExternalUrl: vi.fn(),
      localFileUrl: vi.fn(),
    }),
    props: {
      threadId: 'viewport-thread',
      session,
      sessions: { 'viewport-thread': session },
      onOpenThread: vi.fn(),
    },
  });
  flushSync();
  expect(document.body.textContent).toContain('打开副屏');
  expect(document.body.textContent).toContain('正在显示应用');
});

import { expect, it, vi } from 'vitest';
import { connectAgentViewportRoute } from './agentViewportRoute';
import { formatAppRoute, parseAppRoute } from './appRoute';
import type { AgentViewportHostState } from '../viewport/agentViewport.svelte';

function harness(hash: string) {
  let host: AgentViewportHostState = { type: 'unavailable' };
  let changed = () => {};
  const ports = {
    readHash: () => hash,
    listen: (listener: () => void) => {
      changed = listener;
      return vi.fn();
    },
    readHost: () => host,
    navigate: vi.fn((route, _replace) => {
      hash = formatAppRoute(route);
    }),
    returnToChat: vi.fn(() => {
      hash = '#/chat';
    }),
    loadThread: vi.fn(async (_threadId: string) => {}),
    resume: vi.fn(async (_route: unknown) => {}),
    shrink: vi.fn(async (_threadId: string) => {}),
    onError: vi.fn(),
  };
  return {
    ports,
    setHost: (next: AgentViewportHostState) => {
      host = next;
    },
    change: (next: string) => {
      hash = next;
      changed();
    },
  };
}

it.each(['icon', 'composer', 'currentTurn'] as const)(
  '刷新恢复 %s，不自动改成其它面板',
  async (panel) => {
    const route = { type: 'agentViewport', threadId: 'thread/a', panel } as const;
    expect(parseAppRoute(formatAppRoute(route))).toEqual(route);
    const { ports } = harness(formatAppRoute(route));
    const sync = connectAgentViewportRoute(ports);
    await sync.ready;
    expect(ports.loadThread).toHaveBeenCalledWith('thread/a');
    expect(ports.resume).toHaveBeenCalledWith(route);
    sync.destroy();
  },
);

it('宿主打开副屏进入路由，面板变化替换路由，返回聊天切成小窗', async () => {
  const h = harness('#/chat');
  const sync = connectAgentViewportRoute(h.ports);
  await sync.ready;
  const presentation = {
    type: 'workspace',
    threadId: 'a',
    panel: 'icon',
    surface: { type: 'wayland', title: '桌面' },
  } as const;
  h.setHost({ type: 'available', presentation });
  sync.publish();
  expect(h.ports.navigate).toHaveBeenLastCalledWith(
    { type: 'agentViewport', threadId: 'a', panel: 'icon' },
    false,
  );
  h.setHost({ type: 'available', presentation: { ...presentation, panel: 'composer' } });
  sync.publish();
  expect(h.ports.navigate).toHaveBeenLastCalledWith(
    { type: 'agentViewport', threadId: 'a', panel: 'composer' },
    true,
  );
  h.change('#/chat');
  await vi.waitFor(() => expect(h.ports.shrink).toHaveBeenCalledWith('a'));
  sync.destroy();
});

it('全屏切成小窗后返回聊天路由，不隐藏小窗', async () => {
  const h = harness('#/chat');
  const sync = connectAgentViewportRoute(h.ports);
  await sync.ready;
  h.setHost({
    type: 'available',
    presentation: {
      type: 'workspace',
      threadId: 'a',
      panel: 'icon',
      surface: { type: 'wayland', title: '桌面' },
    },
  });
  sync.publish();
  h.setHost({
    type: 'available',
    presentation: { type: 'windowed', threadId: 'a', panel: 'icon', surface: { type: 'wayland', title: '桌面' } },
  });
  sync.publish();
  expect(h.ports.returnToChat).toHaveBeenCalledOnce();
  h.change('#/chat');
  await vi.waitFor(() => expect(h.ports.readHash()).toBe('#/chat'));
  expect(h.ports.shrink).not.toHaveBeenCalled();
  sync.destroy();
});

it('恢复失败保留路由并报错，不退回聊天假装成功', async () => {
  const h = harness('#/agent-viewport/a/currentTurn');
  h.ports.resume.mockRejectedValueOnce(new Error('workspace not found'));
  const sync = connectAgentViewportRoute(h.ports);
  await sync.ready;
  h.setHost({ type: 'available', presentation: { type: 'full' } });
  sync.publish();
  expect(h.ports.onError).toHaveBeenCalledOnce();
  expect(h.ports.returnToChat).not.toHaveBeenCalled();
  sync.destroy();
});

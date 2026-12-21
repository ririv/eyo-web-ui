import { useMockBridgeTimers } from '../testSetup';
import { describe, expect, it, vi } from 'vitest';
import { MockBridgeImpl } from '..';
import {
  createAgentViewportFullMockNotification,
  createAgentViewportMinimizedMockNotification,
  createAgentViewportMockNotification,
  createAgentViewportWindowMockNotification,
  agentViewportMockSurface,
} from '../../../viewport/agentViewportMock';

describe('Mock · 副屏工作区', () => {
  useMockBridgeTimers();

  it('Android 副屏 Mock 保留类型并复用面板切换', async () => {
    const notifications: Array<{
      method: string;
      params: Record<string, unknown>;
    }> = [];
    const bridge = new MockBridgeImpl(
      () => {},
      (method, params) => notifications.push({ method, params }),
    );
    await bridge.callV2('i-mock/workspace/android', {
      threadId: 'android',
      panel: 'currentTurn',
    });
    await bridge.callV2('i-platform/workspace/panel/set', {
      threadId: 'android',
      panel: 'icon',
    });
    expect(notifications.at(-1)?.params).toEqual({
      threadId: 'android',
      mode: 'icon',
      surface: { type: 'android', title: 'Android App' },
      workspaceThreadIds: ['android'],
    });
    await bridge.callV2('i-platform/workspace/thread/remove', { threadId: 'android' });
    expect(notifications.at(-1)?.params).toEqual({
      threadId: null,
      mode: 'full',
      workspaceThreadIds: [],
    });
  });

  it('切换副屏面板时回推宿主通知', async () => {
    const notifications: Array<{
      method: string;
      params: Record<string, unknown>;
    }> = [];
    const bridge = new MockBridgeImpl(
      () => {},
      (method, params) => notifications.push({ method, params }),
    );

    await bridge.callV2('i-platform/workspace/panel/set', {
      threadId: 'mock-thread-id',
      panel: 'composer',
    });

    expect(notifications).toEqual([
      {
        method: 'host/agentViewport',
        params: createAgentViewportMockNotification('mock-thread-id', 'composer', [
          'mock-thread-id',
        ]),
      },
    ]);
  });

  it('副屏缩成小窗并放大时保留原来的内容和面板', async () => {
    const notifications: Array<{
      method: string;
      params: Record<string, unknown>;
    }> = [];
    const bridge = new MockBridgeImpl(
      () => {},
      (method, params) => notifications.push({ method, params }),
    );

    const threadId = 'mock-thread-id';
    await bridge.callV2('i-platform/workspace/panel/set', { threadId, panel: 'composer' });
    notifications.length = 0;
    await bridge.callV2('i-platform/workspace/layout/set', { threadId, layout: 'windowed' });
    await bridge.callV2('i-platform/workspace/layout/set', {
      threadId,
      layout: 'fullscreen',
      panel: 'composer',
    });

    expect(notifications).toEqual([
      {
        method: 'host/agentViewport',
        params: createAgentViewportWindowMockNotification(
          threadId,
          'composer',
          [threadId],
          agentViewportMockSurface,
        ),
      },
      {
        method: 'host/agentViewport',
        params: createAgentViewportMockNotification(threadId, 'composer', [threadId]),
      },
    ]);
  });

  it('删除会话时从宿主清单移除小窗', async () => {
    const notifications = vi.fn();
    const bridge = new MockBridgeImpl(() => {}, notifications);
    await bridge.callV2('i-platform/workspace/panel/set', { threadId: 'a', panel: 'icon' });
    await bridge.callV2('i-platform/workspace/layout/set', {
      threadId: 'a',
      layout: 'windowed',
    });
    expect(notifications).toHaveBeenLastCalledWith(
      'host/agentViewport',
      createAgentViewportWindowMockNotification('a', 'icon', ['a'], agentViewportMockSurface),
    );
    await bridge.callV2('i-platform/workspace/thread/remove', { threadId: 'a' });
    expect(notifications).toHaveBeenLastCalledWith(
      'host/agentViewport',
      createAgentViewportFullMockNotification([]),
    );
  });

  it('切回会话时恢复它自己的副屏布局', async () => {
    const notifications = vi.fn();
    const bridge = new MockBridgeImpl(() => {}, notifications);
    await bridge.callV2('i-platform/workspace/panel/set', { threadId: 'a', panel: 'icon' });
    await bridge.callV2('i-platform/workspace/layout/set', {
      threadId: 'a',
      layout: 'minimized',
    });
    await bridge.callV2('i-platform/workspace/panel/set', {
      threadId: 'b',
      panel: 'composer',
    });

    await bridge.callV2('i-platform/workspace/thread/select', { threadId: 'a' });
    expect(notifications).toHaveBeenLastCalledWith(
      'host/agentViewport',
      createAgentViewportMinimizedMockNotification('a', ['a', 'b'], agentViewportMockSurface),
    );
    await bridge.callV2('i-platform/workspace/thread/select', { threadId: null });
    expect(notifications).toHaveBeenLastCalledWith(
      'host/agentViewport',
      createAgentViewportFullMockNotification(['a', 'b']),
    );
  });

  it.each(['i-platform/workspace/layout/set', 'i-platform/workspace/panel/set'])(
    '%s 模拟失败不改变视图，重试恢复正常',
    async (method) => {
      const notifications = vi.fn();
      const bridge = new MockBridgeImpl(() => {}, notifications);
      await bridge.callV2('i-mock/workspace/failNext', {});
      const params = { threadId: 'mock-thread-id', panel: 'composer', layout: 'fullscreen' };
      await expect(bridge.callV2(method, params)).rejects.toThrow(
        'Mock workspace action failed',
      );
      expect(notifications).not.toHaveBeenCalled();
      await bridge.callV2(method, params);
      expect(notifications).toHaveBeenCalledOnce();
    },
  );
});

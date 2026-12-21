import { describe, expect, it } from 'vitest';
import { BuildFeature } from '../buildFeatures';
import { AgentViewportStore, parseAgentViewportPresentation } from './agentViewport.svelte';

describe('parseAgentViewportPresentation', () => {
  it('Android 虚拟屏使用原生副屏面板，不冒充浏览器或 Wayland', () => {
    expect(
      parseAgentViewportPresentation({
        threadId: 'android',
        mode: 'composer',
        surface: { type: 'android', title: 'Android App' },
      }),
    ).toEqual({
      type: 'workspace',
      threadId: 'android',
      panel: 'composer',
      surface: { type: 'android', title: 'Android App' },
    });
  });
  it('VNC 副屏保留自己的表面类型和任务类型', () => {
    const threadId = 'remote';
    const surface = { type: 'vnc', title: '远程桌面' };
    const features = [BuildFeature.Vnc];
    expect(parseAgentViewportPresentation({ threadId, mode: 'icon', surface }, features)).toEqual({
      type: 'workspace', threadId, panel: 'icon', surface,
    });
    expect(parseAgentViewportPresentation({ threadId, mode: 'minimized', task: surface, rearTaskType: 'wayland' }, features)).toEqual({
      type: 'minimized', threadId, task: surface, rearTaskType: 'wayland',
    });
  });
  it('未启用 VNC 时拒绝宿主发送的 VNC 副屏、气泡和后台气泡', () => {
    const threadId = 'remote';
    const surface = { type: 'vnc', title: '远程桌面' };
    const android = { type: 'android', title: 'Android App' };
    for (const params of [
      { threadId, mode: 'icon', surface },
      { threadId, mode: 'minimized', task: surface, rearTaskType: null },
      { threadId, mode: 'minimized', task: android, rearTaskType: 'vnc' },
    ]) {
      expect(() => parseAgentViewportPresentation(params, [])).toThrow('当前构建未启用 VNC');
    }
  });
  it('解析宿主全屏状态', () => {
    expect(parseAgentViewportPresentation({ threadId: null, mode: 'full' })).toEqual({
      type: 'full',
    });
  });

  it('收起通知保留当前会话以及前后台气泡类型', () => {
    const task = { type: 'browser', title: '浏览器' };
    const store = new AgentViewportStore();
    const rearTaskType = 'wayland';
    store.applyHostNotification({ mode: 'minimized', threadId: 'a', task, rearTaskType, workspaceThreadIds: ['a'] });
    expect(store.state).toEqual({ type: 'available', presentation: { type: 'minimized', threadId: 'a', task, rearTaskType } });
    store.applyHostNotification({ mode: 'full', threadId: null, workspaceThreadIds: ['a'] });
    expect(store.state).toEqual({ type: 'available', presentation: { type: 'full' } });
  });

  it.each(['icon', 'composer', 'currentTurn'] as const)('解析宿主 %s 状态', (panel) => {
    expect(
      parseAgentViewportPresentation({
        threadId: 'thread-1',
        mode: panel,
        surface: {
          type: 'browser',
          title: '浏览器',
          url: 'https://example.com',
          canGoBack: true,
          canGoForward: false,
          loading: false,
        },
      }),
    ).toEqual({
      type: 'workspace',
      threadId: 'thread-1',
      panel,
      surface: {
        type: 'browser',
        title: '浏览器',
        url: 'https://example.com',
        canGoBack: true,
        canGoForward: false,
        loading: false,
      },
    });
  });

  it('拒绝不完整的宿主状态', () => {
    expect(() => parseAgentViewportPresentation({ threadId: null, mode: 'composer' })).toThrow(
      'threadId',
    );
    expect(() => parseAgentViewportPresentation({ threadId: 'thread-1', mode: 'full' })).toThrow(
      'threadId',
    );
    expect(() => parseAgentViewportPresentation({ threadId: 'thread-1', mode: 'unknown' })).toThrow(
      'mode',
    );
    expect(() =>
      parseAgentViewportPresentation({ threadId: 'thread-1', mode: 'composer' }),
    ).toThrow('surface');
    expect(() =>
      parseAgentViewportPresentation({
        threadId: 'thread-1',
        mode: 'composer',
        surface: { type: 'browser', title: '浏览器', url: 'https://example.com' },
      }),
    ).toThrow('canGoBack');
  });
});

describe('AgentViewportStore', () => {
  const surface = { type: 'wayland', title: '桌面' } as const;

  it('全屏、小窗、再放大始终投影同一个副屏和同一个面板', () => {
    const store = new AgentViewportStore();
    const params = { threadId: 'a', workspaceThreadIds: ['a'], surface };
    store.applyHostNotification({ ...params, mode: 'currentTurn' });
    store.applyHostNotification({ ...params, mode: 'windowed', panel: 'currentTurn' });
    expect(store.state).toEqual({
      type: 'available',
      presentation: { type: 'windowed', threadId: 'a', panel: 'currentTurn', surface },
    });
    store.applyHostNotification({ ...params, mode: 'currentTurn' });
    expect(store.state).toEqual({
      type: 'available',
      presentation: { type: 'workspace', threadId: 'a', panel: 'currentTurn', surface },
    });
  });

  it('其他会话仍持有副屏时不改变聊天投影，移除会话才清理它的停靠记录', () => {
    const store = new AgentViewportStore();
    const rect = { box: { left: 0, top: 0, width: 100, height: 100 }, viewport: { width: 400, height: 600 } };
    store.setDockRect('a', 'composer', rect);
    store.setDockRect('b', 'composer', rect);
    store.applyHostNotification({ threadId: null, mode: 'full', workspaceThreadIds: ['a', 'b'] });
    expect(store.state).toEqual({ type: 'available', presentation: { type: 'full' } });
    expect(store.dockRectsFor('a')).toEqual({ composer: rect });
    store.applyHostNotification({ threadId: null, mode: 'full', workspaceThreadIds: ['b'] });
    expect(store.dockRectsFor('a')).toEqual({});
    expect(store.dockRectsFor('b')).toEqual({ composer: rect });
  });
});

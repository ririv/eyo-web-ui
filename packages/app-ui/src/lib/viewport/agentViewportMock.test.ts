import { describe, expect, it } from 'vitest';
import {
  createAgentViewportFullMockNotification,
  createAgentViewportMockNotification,
  parseAppMockView,
} from './agentViewportMock';

describe('parseAppMockView', () => {
  it('保留普通应用 Mock 入口', () => {
    expect(parseAppMockView('?mock')).toEqual({ type: 'application' });
    expect(parseAppMockView('?mock=true')).toEqual({ type: 'application' });
  });

  it('解析独立 Agent 副屏入口', () => {
    expect(parseAppMockView('?mock=agent-viewport')).toEqual({
      type: 'agentViewport',
      panel: 'currentTurn',
    });
  });

  it('拒绝未知 Mock 入口', () => {
    expect(() => parseAppMockView('?mock=unknown')).toThrow('不支持的 Mock 地址');
  });
});

describe('createAgentViewportMockNotification', () => {
  it('使用指定会话和面板构造完整宿主通知', () => {
    expect(createAgentViewportMockNotification('thread-1', 'composer', ['thread-1'])).toEqual({
      workspaceThreadIds: ['thread-1'],
      threadId: 'thread-1',
      mode: 'composer',
      surface: {
        type: 'browser',
        title: '副屏浏览器',
        url: 'https://example.com/workspace',
        canGoBack: true,
        canGoForward: false,
        loading: false,
      },
    });
  });

  it('构造返回完整主界面的宿主通知', () => {
    expect(createAgentViewportFullMockNotification(['thread-1'])).toEqual({
      threadId: null,
      mode: 'full',
      workspaceThreadIds: ['thread-1'],
    });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { McpServerState, type SessionSnapshot } from '$lib/types';
import type { BridgeRuntimeClient } from '../root-client';
import { setRootClient } from '../root-client';
import { handleGlobalNotification } from './global';


function uiState(): SessionSnapshot {
  // 只构造本测试关心的字段。
  return {
    active: { mcpStartupStatus: null },
    background: { mcpStartupStatus: null },
  } as unknown as SessionSnapshot;
}

let state: SessionSnapshot;
let client: BridgeRuntimeClient;

beforeEach(() => {
  state = uiState();
  client = {
    notify: vi.fn((next: SessionSnapshot) => {
      state = next;
    }),
    getSessionSnapshot: vi.fn(() => state),
  } as unknown as BridgeRuntimeClient;
  setRootClient(client);
});

afterEach(() => {
  setRootClient(null);
});

describe('MCP 启动状态通知', () => {
  it('按 threadId 记到对应会话，而不是当前打开的会话', () => {
    handleGlobalNotification('mcpServer/startupStatus/updated', {
      threadId: 'background',
      name: 'github',
      status: McpServerState.Starting,
    });

    expect(state.background?.mcpStartupStatus).toEqual({
      github: { state: McpServerState.Starting },
    });
    expect(state.active?.mcpStartupStatus).toBeNull();
  });

  it('没有 threadId 的状态不归属任何会话', () => {
    handleGlobalNotification('mcpServer/startupStatus/updated', {
      threadId: null,
      name: 'github',
      status: McpServerState.Starting,
    });

    expect(client.notify).not.toHaveBeenCalled();
  });
});

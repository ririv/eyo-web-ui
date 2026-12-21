import { describe, expect, it, vi } from 'vitest';
import type { BridgeClient } from '../appServer';
import { HostExecutionApproval } from './hostExecutionApproval.svelte';
import { HOST_EXECUTION_APPROVAL_METHOD } from './sshExecutionApproval';
import { HOST_INTERACTION_CHANGED, RESTORE_INTERACTIONS_METHOD, publishHostInteractionEvent } from '$lib/hostInteractionSnapshot';
import { MOCK_SSH_PROFILE } from '$lib/bridge/mock/platform/sshStorage';
import type { PendingExecutionApproval } from './sshExecutionApproval';

const pending: PendingExecutionApproval = {
  requestId: 'request',
  threadId: 'thread',
  turnId: 'turn',
  request: {
    type: 'connect',
    profile: MOCK_SSH_PROFILE,
    verification: { type: 'ready', verification: { type: 'knownHostsFile', path: '/mock/known_hosts' } },
    bindCurrentThread: true,
    passwordStatus: { type: 'notSaved' },
  },
};
const hostRequests = [{ kind: 'executionApproval', threadId: 'thread', requestId: 'request', payload: pending }];

describe('Rust 执行环境确认的页面投影', () => {
  function setup(rpc = vi.fn()) {
    const applyHostExecutionBinding = vi.fn();
    const client = {
      rpc,
      applyHostExecutionBinding,
      rememberHostExecutionProvider: vi.fn(),
    } as unknown as ConstructorParameters<typeof HostExecutionApproval>[0];
    const store = new HostExecutionApproval(client, vi.fn(), vi.fn());
    return { store, applyHostExecutionBinding };
  }

  it('新页面读取正在等待的原请求，只有用户决定时才回复', async () => {
    const rpc = vi.fn().mockResolvedValue({ hostRequests, executionBindings: [] });
    const { store } = setup(rpc);
    store.focus('thread');
    await store.refresh();
    expect(store.pending?.requestId).toBe('request');
    expect(rpc.mock.calls.every(([method]) => method === RESTORE_INTERACTIONS_METHOD)).toBe(true);
    const page = setup(rpc).store;
    page.focus('thread');
    await page.refresh();
    page.pending?.decide({ type: 'decline' });
    page.pending?.decide({ type: 'decline' });
    expect(rpc.mock.calls.filter(([, params]) => params.type === 'decide')).toEqual([
      [
        HOST_EXECUTION_APPROVAL_METHOD,
        {
          type: 'decide',
          threadId: 'thread',
          requestId: 'request',
          decision: { type: 'decline' },
        },
      ],
    ]);
  });

  it('已发布环境只应用一次，确认后才允许宿主回收', async () => {
    const rpc = vi.fn();
    rpc.mockImplementation((method) =>
      Promise.resolve(
        method === RESTORE_INTERACTIONS_METHOD
          ? { hostRequests: [], executionBindings: [{ threadId: 'thread', revision: 'v1', provider: null, cwd: 'file:///app' }] }
          : {},
      ),
    );
    const { store, applyHostExecutionBinding } = setup(rpc);
    const unsubscribe = store.subscribe();
    try {
      store.focus('thread');
      await store.refresh();
      publishHostInteractionEvent(HOST_INTERACTION_CHANGED, { threadId: 'thread' });
      await store.refresh();
      expect(applyHostExecutionBinding).toHaveBeenCalledExactlyOnceWith(
        'thread',
        'file:///app',
        null,
      );
      expect(rpc).toHaveBeenCalledWith(HOST_EXECUTION_APPROVAL_METHOD, {
        type: 'acknowledgeBinding',
        threadId: 'thread',
        revision: 'v1',
      });
    } finally {
      unsubscribe();
    }
  });

  it('切换会话后不能按前一个会话遗留的卡片答复', async () => {
    const rpc = vi.fn().mockResolvedValue({ hostRequests, executionBindings: [] });
    const { store } = setup(rpc);
    store.focus('thread');
    await store.refresh();
    const previous = store.pending;
    store.focus('other');
    previous?.decide({ type: 'decline' });
    expect(rpc.mock.calls.every(([method]) => method === RESTORE_INTERACTIONS_METHOD)).toBe(true);
  });

  it('SSH 授权随悬浮窗会话读取，返回该会话复用同一请求', async () => {
    const rpc = vi.fn(async (_method, params) => ({
      hostRequests: params.threadIds.includes('thread') ? hostRequests : [],
      executionBindings: [],
    }));
    const { store } = setup(rpc);
    store.focus('other', 'thread');
    await store.refresh();
    const floating = store.pendingFor('thread');
    expect(floating?.requestId).toBe('request');
    expect(store.pending).toBeNull();
    store.focus('thread');
    expect(store.pending).toBe(floating);
  });
});

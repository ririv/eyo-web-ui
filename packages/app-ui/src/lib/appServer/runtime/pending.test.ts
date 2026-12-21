import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  pendingApprovals,
  approvalResponse,
  pendingUserInputs,
  pendingElicitations,
  pendingKey,
  pendingReplies,
  rejectBackendRepliesOnDisconnect,
  respondPendingApproval,
  respondPendingUserInput,
  respondPendingElicitation,
} from './pending';

afterEach(() => {
  pendingReplies.clear();
  pendingApprovals.clear();
  pendingUserInputs.clear();
  pendingElicitations.clear();
});

describe('交互回复提交边界', () => {
  it.each(['backendWs', 'backendPort'] as const)('%s 断线只拒绝属于该连接的 RPC', (channel) => {
    const backendReject = vi.fn();
    const portReject = vi.fn();
    pendingReplies.set('backend', {
      channel,
      resolve: vi.fn(),
      reject: backendReject,
    });
    pendingReplies.set('platform', { channel: 'port', resolve: vi.fn(), reject: portReject });
    pendingUserInputs.set('thread:input', 42);
    rejectBackendRepliesOnDisconnect(channel);
    expect(backendReject).toHaveBeenCalledOnce();
    expect(backendReject).toHaveBeenCalledWith(expect.any(Error));
    expect(portReject).not.toHaveBeenCalled();
    expect(pendingReplies.has('backend')).toBe(false);
    expect(pendingReplies.has('platform')).toBe(true);
    expect(pendingUserInputs.has('thread:input')).toBe(true);
    rejectBackendRepliesOnDisconnect(channel);
    expect(backendReject).toHaveBeenCalledOnce();
  });
  it.each(['approval', 'input', 'elicitation'] as const)(
    '%s 发送失败后保留，重试成功后移除且不重复发送',
    (type) => {
      const key = pendingKey('thread', 'request');
      const entry = { id: 42, kind: 'exec' as const, responses: { accept: {} } };
      const run = (send: () => void) => {
        if (type === 'approval') return respondPendingApproval('thread', 'request', 'exec', send);
        if (type === 'input') return respondPendingUserInput('thread', 'request', send);
        return respondPendingElicitation('thread', 'request', send);
      };
      if (type === 'approval') pendingApprovals.set(key, entry);
      else if (type === 'input') pendingUserInputs.set(key, 42);
      else pendingElicitations.set(key, 42);
      const map =
        type === 'approval'
          ? pendingApprovals
          : type === 'input'
            ? pendingUserInputs
            : pendingElicitations;
      expect(() =>
        run(() => {
          throw new Error('transport failed');
        }),
      ).toThrow('transport failed');
      expect(map.has(key)).toBe(true);
      const send = vi.fn(() => expect(map.has(key)).toBe(true));
      run(send);
      expect(map.has(key)).toBe(false);
      expect(run(send)).toBeNull();
      expect(send).toHaveBeenCalledOnce();
    },
  );
});

it('精确发送网络策略，未知动作报错且保留待处理请求', () => {
  const response = {
    decision: {
      applyNetworkPolicyAmendment: {
        network_policy_amendment: { action: 'deny', host: 'example.com' },
      },
    },
  };
  const entry = {
    id: 42,
    kind: 'exec' as const,
    responses: {
      accept: { decision: 'accept' },
      'network:deny:example.com': response,
    },
  };
  pendingApprovals.set(pendingKey('thread', 'request'), entry);
  expect(approvalResponse(entry, 'network:deny:example.com')).toBe(response);
  const send = vi.fn();
  expect(() =>
    respondPendingApproval('thread', 'request', 'exec', (pending) =>
      send(approvalResponse(pending, 'missing')),
    ),
  ).toThrow('Unknown approval action');
  expect(send).not.toHaveBeenCalled();
  expect(pendingApprovals.has(pendingKey('thread', 'request'))).toBe(true);
});

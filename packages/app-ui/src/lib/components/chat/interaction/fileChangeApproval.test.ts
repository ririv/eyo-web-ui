import { expect, it, vi } from 'vitest';
import { MockAction, MockBridgeImpl } from '$lib/bridge/mock';
import {
  fileChangeApprovalItem,
  fileChangeApprovalLines,
  isFileChangeFeedback,
} from './fileChangeApproval';
import { createFloatingInteractionForm } from './floatingInteractionForm';

function preview() {
  const mock = new MockBridgeImpl(() => {});
  mock.debugTrigger(MockAction.FileChangeApproval);
  const state = mock.getState();
  const threadId = state.view.activeSessionId!;
  const session = state.sessions[threadId];
  const request = session.pendingInteractions[0];
  if (request?.type !== 'approval') throw new Error('预期文件修改审批');
  const bridge = {
    approveCommand: vi.fn(),
    denyCommand: vi.fn(),
    respondUserInput: vi.fn(),
    resolveElicitation: vi.fn(),
    openAuthorizationUrl: vi.fn(),
  };
  return { session, threadId, request, bridge };
}

it('真实投影只关联同一轮次的文件条目，并明确列出改动路径', () => {
  const { session, request } = preview();
  expect(fileChangeApprovalItem(session, request.value)?.changes.map(({ kind }) => kind.type))
    .toEqual(['add', 'update', 'delete']);
  const lines = fileChangeApprovalLines(session, request.value);
  expect(lines).toEqual([
    expect.stringContaining('docs/usage.md'),
    expect.stringContaining('src/settings.ts'),
    expect.stringContaining('docs/legacy.md'),
  ]);
  expect(fileChangeApprovalLines(session, { ...request.value, turnId: 'other-turn' })).toEqual([]);
});

it('无清单时不能批准；取消带说明只发送中止决策，说明由用户另行输入', async () => {
  const { session, threadId, request, bridge } = preview();
  const waiting = createFloatingInteractionForm(bridge, threadId, request);
  expect(waiting.presentation.actions.map(({ id }) => id)).toEqual(['decline', 'cancel']);
  await expect(waiting.respond('accept', {})).rejects.toThrow('待办操作已失效');
  expect(bridge.approveCommand).not.toHaveBeenCalled();
  const ready = createFloatingInteractionForm(
    bridge, threadId, request, fileChangeApprovalLines(session, request.value),
  );
  expect(ready.presentation.actions.map(({ id }) => id)).toEqual([
    'accept', 'acceptForSession', 'decline', 'cancel',
  ]);
  expect(isFileChangeFeedback(request.value, 'cancel')).toBe(true);
  expect(isFileChangeFeedback(request.value, 'decline')).toBe(false);
  await ready.respond('cancel', {});
  expect(bridge.approveCommand).toHaveBeenCalledExactlyOnceWith(
    threadId, request.value.id, 'patch', 'cancel',
  );
});

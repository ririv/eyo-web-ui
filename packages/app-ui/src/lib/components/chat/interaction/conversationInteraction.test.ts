import { expect, it, vi } from 'vitest';
import { createSessionState } from '$lib/stores/sessionState';
import { createHostApprovals } from '$lib/hostApprovals';
import {
  conversationRequestCardKey,
  floatingInteractionLabel,
  selectConversationInteraction,
} from './conversationInteraction';
import * as m from '$lib/paraglide/messages.js';
import { MOCK_SSH_PROFILE } from '$lib/bridge/mock/platform/sshStorage';
import type { SshExecutionApprovalRequest } from '$lib/executionProviders/sshExecutionApproval';

const sshRequest: SshExecutionApprovalRequest = {
  type: 'connect',
  threadId: 'assistant',
  profile: MOCK_SSH_PROFILE,
  verification: { type: 'ready', verification: { type: 'knownHostsFile', path: '/mock/known_hosts' } },
  bindCurrentThread: true,
  passwordStatus: { type: 'notSaved' },
};

const host = (
  ssh: ReturnType<Parameters<typeof createHostApprovals>[0]['pendingFor']>,
  phone: ReturnType<Parameters<typeof createHostApprovals>[1]['pendingFor']>,
) => createHostApprovals({ pendingFor: () => ssh }, { pendingFor: () => phone });

function sessionWithQuestion() {
  const session = createSessionState({
    threadId: 'assistant',
    title: '悬浮会话',
    lastModified: '2026-11-22',
    parentThreadId: null,
    agentNickname: null,
    agentRole: null,
    canAcceptDirectInput: true,
  });
  session.pendingInteractions = [{ type: 'userInput', value: { id: 'question', questions: [] } }];
  return session;
}

it('浮窗与主聊天共用待办顺序，且不显示其他会话的授权', () => {
  const session = sessionWithQuestion();
  const ssh = {
    requestId: 'ssh',
    request: sshRequest,
    decide: vi.fn(),
  };
  const phoneControl = {
    requestId: 'phone',
    request: { type: 'adb' as const, threadId: 'other' },
    decide: vi.fn(),
  };
  const first = selectConversationInteraction(session, host(ssh, phoneControl))!;
  expect(first).toEqual({ request: { type: 'ssh', value: ssh }, remaining: 1 });
  expect(floatingInteractionLabel(first.request)).toBe(m.floating_chat_waiting_approval());
  const next = selectConversationInteraction(session, host(null, phoneControl))!;
  expect(next.remaining).toBe(0);
  expect(floatingInteractionLabel(next.request)).toBe(m.floating_chat_waiting_answer());
  expect(selectConversationInteraction(null, host(ssh, phoneControl))).toBeNull();
});

it('MCP 请求显示等待 MCP 确认，处理后不再显示待办', () => {
  const session = sessionWithQuestion();
  session.pendingInteractions = [
    {
      type: 'elicitation',
      value: { requestId: 'mcp', serverName: 'mock', message: '确认' },
    },
  ];
  const emptyHost = host(null, null);
  const selected = selectConversationInteraction(session, emptyHost)!;
  expect(floatingInteractionLabel(selected.request)).toBe(m.floating_chat_waiting_mcp());
  session.pendingInteractions = [];
  expect(selectConversationInteraction(session, emptyHost)).toBeNull();
});

it('卡片在队列数量改变时保持身份，跨请求类型和会话时使用独立身份', () => {
  const session = sessionWithQuestion();
  const ssh = {
    requestId: 'question',
    request: sshRequest,
    decide: vi.fn(),
  };
  const phoneControl = {
    requestId: 'question',
    request: { type: 'adb' as const, threadId: 'assistant' },
    decide: vi.fn(),
  };
  const sshFirst = selectConversationInteraction(session, host(ssh, phoneControl))!;
  const sshAlone = selectConversationInteraction(session, host(ssh, null))!;
  const phoneNext = selectConversationInteraction(session, host(null, phoneControl))!;
  const question = selectConversationInteraction(session, host(null, null))!;
  const cardKey = (card: typeof sshFirst) => conversationRequestCardKey('assistant', card.request);

  expect(sshFirst.remaining).toBe(2);
  expect(sshAlone.remaining).toBe(1);
  expect(cardKey(sshFirst)).toBe(cardKey(sshAlone));
  expect(new Set([cardKey(sshFirst), cardKey(phoneNext), cardKey(question)]).size).toBe(3);
  expect(cardKey(question)).not.toBe(conversationRequestCardKey('other', question.request));
});

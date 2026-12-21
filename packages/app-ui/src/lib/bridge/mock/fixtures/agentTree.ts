import { ExecStatus, ChatRenderItemType, type ChatRenderItem } from '@ririv/agent-ui';
import { type SessionStatePayload } from '$lib/types';
import { createMockSession } from './session';

const mockAgentModelIdentity = { model: 'gpt-5.4', modelProvider: 'openai' };

export function mockSubagentActivity(
  id: string,
  agentThreadId: string,
  agentPath: string,
  activity: 'started' | 'completed',
): Extract<ChatRenderItem, { type: typeof ChatRenderItemType.CollabToolCall }> {
  return {
    type: ChatRenderItemType.CollabToolCall,
    data: {
      kind: 'activity', id, activity, agentThreadId, agentPath, agentName: null,
      status: ExecStatus.Success,
      model: activity === 'started' ? mockAgentModelIdentity.model : null,
      reasoningEffort: activity === 'started' ? 'high' : null,
    },
  };
}

/** 创建固定页面和交互场景共用的 1 → 2 → 3 子 Agent 数据。 */
export function createMockAgentTree(
  parentThreadId: string,
  cwd: string | undefined,
  callId: string,
  callState: 'running' | 'completed',
  now = Date.now(),
) {
  const childThreadId = 'agent-thread-1';
  const grandchildThreadId = 'agent-thread-2';
  const secondChildThreadId = 'agent-thread-3';
  const secondGrandchildThreadId = 'agent-thread-4';
  const thirdGrandchildThreadId = 'agent-thread-5';
  const sessions: Record<string, SessionStatePayload> = {
    [grandchildThreadId]: createMockSession(
      grandchildThreadId,
      '子 Agent · 审批核对',
      '刚刚',
      [
        {
          type: ChatRenderItemType.UserMessage,
          data: {
            id: 'grandchild-task',
            content: '复核审批组件的状态和拒绝原因展示。',
            turnStartedAtMs: now - 7_000,
          },
        },
        {
          type: ChatRenderItemType.AgentMessage,
          data: {
            id: 'grandchild-result',
            content: '复核完成：状态展示一致，拒绝原因保留完整。',
            isStreaming: false,
            phase: 'final_answer',
            turnCompletedAtMs: now - 1_600,
            turnDurationMs: 5_400,
          },
        },
      ],
      cwd,
      {
        type: 'subAgent',
        parentThreadId: childThreadId,
        agentNickname: '审批核对',
        agentRole: '复核 Agent',
      },
      { type: 'none' },
    ),
    [childThreadId]: createMockSession(
      childThreadId,
      '子 Agent · 界面检查',
      '刚刚',
      [
        {
          type: ChatRenderItemType.UserMessage,
          data: {
            id: 'child-task',
            content: '检查 app-ui 的审批交互是否和 TUI 对齐，并给出需要调整的点。',
            turnStartedAtMs: now - 12_000,
          },
        },
        {
          type: ChatRenderItemType.Reasoning,
          data: {
            id: 'child-reasoning',
            summary: ['核对审批组件与 TUI 的交互'],
            content: '先核对现有审批组件，再比较工具调用在不同状态下的交互。',
            isStreaming: false,
          },
        },
        mockSubagentActivity('nested-agent-demo', grandchildThreadId, '/root/ui/audit', 'started'),
        {
          type: ChatRenderItemType.AgentMessage,
          data: {
            id: 'child-result',
            content: '检查完成：审批状态和工具时间线已经对齐，建议继续保留明确的拒绝原因。',
            isStreaming: false,
            phase: 'final_answer',
            turnCompletedAtMs: now - 1_800,
            turnDurationMs: 10_200,
          },
        },
      ],
      cwd,
      {
        type: 'subAgent',
        parentThreadId,
        agentNickname: '界面检查',
        agentRole: '审查 Agent',
      },
      { type: 'none' },
    ),
    [secondGrandchildThreadId]: createMockSession(
      secondGrandchildThreadId,
      '子 Agent · 性能核验',
      '刚刚',
      [
        {
          type: ChatRenderItemType.UserMessage,
          data: {
            id: 'second-grandchild-task',
            content: '核验移动端会话列表的渲染性能。',
            turnStartedAtMs: now - 6_000,
          },
        },
        {
          type: ChatRenderItemType.AgentMessage,
          data: {
            id: 'second-grandchild-result',
            content: '核验完成：列表滚动和层级展开保持稳定。',
            isStreaming: false,
            phase: 'final_answer',
            turnCompletedAtMs: now - 1_200,
            turnDurationMs: 4_800,
          },
        },
      ],
      cwd,
      {
        type: 'subAgent',
        parentThreadId: secondChildThreadId,
        agentNickname: '性能核验',
        agentRole: '性能 Agent',
      },
      { type: 'none' },
    ),
    [thirdGrandchildThreadId]: createMockSession(
      thirdGrandchildThreadId,
      '子 Agent · 手势核验',
      '刚刚',
      [
        {
          type: ChatRenderItemType.UserMessage,
          data: {
            id: 'third-grandchild-task',
            content: '核验触摸设备上的展开、收起和点击反馈。',
            turnStartedAtMs: now - 5_000,
          },
        },
        {
          type: ChatRenderItemType.AgentMessage,
          data: {
            id: 'third-grandchild-result',
            content: '核验完成：触摸反馈和层级交互表现正常。',
            isStreaming: false,
            phase: 'final_answer',
            turnCompletedAtMs: now - 800,
            turnDurationMs: 4_200,
          },
        },
      ],
      cwd,
      {
        type: 'subAgent',
        parentThreadId: secondChildThreadId,
        agentNickname: '手势核验',
        agentRole: '交互 Agent',
      },
      { type: 'none' },
    ),
    [secondChildThreadId]: createMockSession(
      secondChildThreadId,
      '子 Agent · 移动端检查',
      '刚刚',
      [
        {
          type: ChatRenderItemType.UserMessage,
          data: {
            id: 'second-child-task',
            content: '检查移动端会话列表和弹层交互。',
            turnStartedAtMs: now - 11_000,
          },
        },
        mockSubagentActivity('second-nested-agent-demo', secondGrandchildThreadId, '/root/mobile/performance', 'started'),
        mockSubagentActivity('third-nested-agent-demo', thirdGrandchildThreadId, '/root/mobile/gesture', 'started'),
        {
          type: ChatRenderItemType.AgentMessage,
          data: {
            id: 'second-child-result',
            content: '移动端检查完成：弹层层级和滚动表现正常。',
            isStreaming: false,
            phase: 'final_answer',
            turnCompletedAtMs: now - 1_600,
            turnDurationMs: 9_400,
          },
        },
      ],
      cwd,
      {
        type: 'subAgent',
        parentThreadId,
        agentNickname: '移动端检查',
        agentRole: '移动端 Agent',
      },
      { type: 'none' },
    ),
  };
  const first = mockSubagentActivity(`${callId}-ui`, childThreadId, '/root/ui', 'started');
  const parentActivities: ChatRenderItem[] = [{
    type: ChatRenderItemType.CollabToolCall,
    data: {
      ...first.data,
      ...(cwd === undefined
        ? {}
        : {
            guardianReview: {
              id: 'guardian-collab-agent-1',
              status: 'approved' as const,
              action: {
                type: 'command' as const,
                command: 'spawnAgent',
                cwd,
              },
              rationale: '固定 Mock 用于展示子代理协作事件附着的自动审批徽标。',
            },
          }),
    },
  }, mockSubagentActivity(`${callId}-mobile`, secondChildThreadId, '/root/mobile', 'started')];
  if (callState === 'completed') {
    parentActivities.push(
      mockSubagentActivity(`${callId}-ui-done`, childThreadId, '/root/ui', 'completed'),
      mockSubagentActivity(`${callId}-mobile-done`, secondChildThreadId, '/root/mobile', 'completed'),
    );
  }
  const orderedSessions: Record<string, SessionStatePayload> = {
    [childThreadId]: sessions[childThreadId]!,
    [grandchildThreadId]: sessions[grandchildThreadId]!,
    [secondChildThreadId]: sessions[secondChildThreadId]!,
    [secondGrandchildThreadId]: sessions[secondGrandchildThreadId]!,
    [thirdGrandchildThreadId]: sessions[thirdGrandchildThreadId]!,
  };
  for (const session of Object.values(orderedSessions)) {
    session.sessionItem.modelIdentity = mockAgentModelIdentity;
  }
  return { childThreadId, sessions: orderedSessions, parentActivities };
}

import { enqueueInteraction } from '$lib/interactions';
import {
  ApprovalKind,
  ChatRenderItemType,
  PlanStepStatus,
  type ChatRenderItem,
} from '@ririv/agent-ui';
import { type SessionStatePayload } from '$lib/types';
import * as m from '$lib/paraglide/messages.js';
import { MockAction } from '../actions';
import { createMockAgentTree, mockPatchFromRenderItems, mockRenderItems } from '../fixtures';
import { showCompactionState } from './compaction';
import { playReasoningPreview } from './reasoningPreview';
import {
  appendMockSubagentReply,
  finishMockSubagentTurn,
  startMockSubagentTurn,
} from '../liveSubagentReplies';
import {
  activeSession,
  appendRenderItem,
  delay,
  type MockScenarioContext,
  type MockScenarioEntry,
} from '../scenarios/scenarioContext';

const MOCK_HOOK_RUN_ID = 'mock-hook-run';

function startHookRun(ctx: MockScenarioContext) {
  const current = activeSession(ctx);
  if (!current) return;
  const existing = mockRenderItems(current.session).filter(
    (item) => item.data.id !== MOCK_HOOK_RUN_ID,
  );
  ctx.updateSession({
    ...mockPatchFromRenderItems([
      ...existing,
      {
        type: ChatRenderItemType.HookRun,
        data: {
          id: MOCK_HOOK_RUN_ID,
          eventName: 'preModelRequest',
          status: 'running',
          statusMessage: null,
          entries: [],
        },
      },
    ]),
  });
}

function completeHookRun(ctx: MockScenarioContext) {
  const current = activeSession(ctx);
  if (!current) return;
  const existing = mockRenderItems(current.session).filter(
    (item) => item.data.id !== MOCK_HOOK_RUN_ID,
  );
  ctx.updateSession({
    ...mockPatchFromRenderItems([
      ...existing,
      {
        type: ChatRenderItemType.HookRun,
        data: {
          id: MOCK_HOOK_RUN_ID,
          eventName: 'postModelRequest',
          status: 'completed',
          statusMessage: null,
          entries: [],
        },
      },
    ]),
  });
}

type MockCollabVariant = 'default' | 'mixedStates' | 'live';

function mockSubagentApproval(session: SessionStatePayload): Pick<SessionStatePayload, 'pendingInteractions'> {
  return {
    pendingInteractions: enqueueInteraction(session.pendingInteractions, {
      type: 'approval',
      value: {
        id: crypto.randomUUID(),
        kind: ApprovalKind.Exec,
        command: 'npm run test:mobile',
        environment: { type: 'identified', environmentId: 'local' },
        reason: m.mock_approval_queue_reason(),
      },
    }),
  };
}

function showCollabToolCall(ctx: MockScenarioContext, variant: MockCollabVariant = 'default') {
  const callId = `collab-${Date.now()}`;
  const liveTurnId = (threadId: string) => `${callId}:${threadId}`;
  const state = ctx.getState();
  const parent = activeSession(ctx);
  if (!parent) throw new Error('创建 Mock 子 Agent 前必须存在活动会话');
  const agentTree = createMockAgentTree(
    parent.session.sessionItem.threadId,
    parent.session.sessionItem.cwd,
    callId,
    variant === 'default' ? 'completed' : 'running',
  );
  if (variant === 'mixedStates') {
    // 固定五种状态，保留观察时间；等待走实际的待审批状态。
    for (const [id, waitsForApproval] of [['agent-thread-1', false], ['agent-thread-3', true]] as const) {
      const running = startMockSubagentTurn(agentTree.sessions[id]!, liveTurnId(id), Date.now());
      agentTree.sessions[id] = waitsForApproval ? { ...running, ...mockSubagentApproval(running) } : running;
    }
    // 使用真实轮次终态，避免仅改导航标签却仍展示成功正文。
    for (const [id, status] of [
      ['agent-thread-4', 'failed'],
      ['agent-thread-5', 'interrupted'],
    ] as const) {
      const session = agentTree.sessions[id]!;
      const turn = session.turns.at(-1)!;
      turn.status = status;
      turn.items = [
        { type: 'agentTaskMessage', id: `${turn.id}:parent-task`, text: '检查移动端窄屏布局并报告结果。' },
        ...turn.items.filter((item) => item.type !== 'userMessage' && item.type !== 'agentMessage'),
      ];
      turn.error =
        status === 'failed'
          ? {
              message: 'Mock: 子代理执行失败',
              codexErrorInfo: null,
              additionalDetails: null,
              misalignment: null,
            }
          : null;
    }
  }
  if (variant === 'live') {
    // 收到新回复之前，胶囊先显示最近开始的子代理。
    const startedAtMs = Date.now();
    const spawnOrder = [
      'agent-thread-1',
      'agent-thread-3',
      'agent-thread-4',
      'agent-thread-5',
      'agent-thread-2',
    ];
    spawnOrder.forEach((threadId, index) => {
      agentTree.sessions[threadId] = startMockSubagentTurn(
        agentTree.sessions[threadId]!,
        liveTurnId(threadId),
        startedAtMs - (spawnOrder.length - index) * 1_000,
      );
    });
  }
  ctx.update({
    sessions: {
      ...state.sessions,
      ...agentTree.sessions,
    },
  });
  for (const activity of agentTree.parentActivities) {
    appendRenderItem(ctx, activity);
  }
  if (variant === 'live') {
    const patchLiveSession = (
      threadId: string,
      update: (session: SessionStatePayload, turnId: string) => Partial<SessionStatePayload>,
    ) => {
      const session = ctx.getState().sessions[threadId];
      const turnId = liveTurnId(threadId);
      if (session?.currentTurnId === turnId) ctx.updateSession(update(session, turnId), threadId);
    };
    const finish = (threadId: string) => patchLiveSession(threadId, finishMockSubagentTurn);
    const reply = (threadId: string, name: string, text: string) =>
      patchLiveSession(threadId, (session, turnId) =>
        appendMockSubagentReply(session, turnId, `${turnId}:${name}`, text),
      );

    // 「界面检查」和「手势核验」先后发出新回复；前者续写不改变焦点。
    setTimeout(() => reply('agent-thread-1', 'first', '正在核对界面布局。'), 700);
    setTimeout(() => reply('agent-thread-5', 'first', '开始验证触摸手势。'), 1_200);
    setTimeout(() => reply('agent-thread-1', 'first', ' 窄屏上的布局也已检查。'), 1_900);
    setTimeout(() => reply('agent-thread-1', 'second', '接着检查设置页。'), 3_600);
    window.setTimeout(() => finish('agent-thread-2'), 1_500);
    window.setTimeout(() => {
      patchLiveSession('agent-thread-3', mockSubagentApproval);
    }, 3_000);
    ['agent-thread-4', 'agent-thread-5', 'agent-thread-1'].forEach((threadId, index) => {
      window.setTimeout(() => finish(threadId), 4_500 + index * 1_500);
    });
  }
}

function togglePlan(ctx: MockScenarioContext) {
  const current = activeSession(ctx);
  if (!current) return;
  const renderItems = mockRenderItems(current.session);
  let latestPlan: Extract<ChatRenderItem, { type: typeof ChatRenderItemType.PlanUpdate }> | null =
    null;
  for (let index = renderItems.length - 1; index >= 0; index -= 1) {
    const item = renderItems[index];
    if (item.type === ChatRenderItemType.PlanUpdate) {
      latestPlan = item;
      break;
    }
  }
  const visiblePlan =
    latestPlan !== null &&
    latestPlan.data.steps.length > 0 &&
    latestPlan.data.steps.some((step) => step.status !== PlanStepStatus.Completed)
      ? latestPlan
      : null;

  appendRenderItem(ctx, {
    type: ChatRenderItemType.PlanUpdate,
    data: visiblePlan
      ? {
          id: `plan-hidden-${Date.now()}`,
          explanation: 'Plan mock 已完成。',
          steps: visiblePlan.data.steps.map((step) => ({
            ...step,
            status: PlanStepStatus.Completed,
          })),
        }
      : {
          id: `plan-visible-${Date.now()}`,
          explanation: '切换 Plan Dock 的显示状态。',
          steps: [
            { text: '检查当前布局', status: PlanStepStatus.Completed },
            { text: '验证 Plan Dock 切换', status: PlanStepStatus.InProgress },
            { text: '确认收起状态', status: PlanStepStatus.Pending },
          ],
        },
  });
}

export const turnActivityScenarios = [
  [
    MockAction.StreamReasoning,
    (ctx, { activeId }) => {
      void playReasoningPreview(ctx, activeId, delay, 'stream');
    },
  ],
  [
    MockAction.ReasoningSummaryRoll,
    (ctx, { activeId }) => {
      void playReasoningPreview(ctx, activeId, delay, 'summary');
    },
  ],
  [
    MockAction.CollabToolCall,
    (ctx, _active, payload) => {
      showCollabToolCall(
        ctx,
        payload === 'mixedStates' || payload === 'live' ? payload : 'default',
      );
    },
  ],
  [
    MockAction.HookStart,
    (ctx, _active) => {
      startHookRun(ctx);
    },
  ],
  [
    MockAction.CompactionStart,
    (ctx, _active) => {
      showCompactionState(ctx, 'running');
    },
  ],
  [
    MockAction.CompactionComplete,
    (ctx, _active) => {
      showCompactionState(ctx, 'completed');
    },
  ],
  [
    MockAction.CompactionFail,
    (ctx, _active) => {
      showCompactionState(ctx, 'failed');
    },
  ],
  [
    MockAction.CompactionInterrupt,
    (ctx, _active) => {
      showCompactionState(ctx, 'interrupted');
    },
  ],
  [
    MockAction.HookComplete,
    (ctx, _active) => {
      completeHookRun(ctx);
    },
  ],
  [
    MockAction.PlanUpdate,
    (ctx, _active) => {
      togglePlan(ctx);
    },
  ],
  [
    MockAction.ToggleAgentTurn,
    (ctx, { session }) => {
      ctx.updateSession(
        session.agentTurnRunning
          ? { agentTurnRunning: false, currentTurnId: null, currentTurnStartedAtMs: null }
          : {
              agentTurnRunning: true,
              currentTurnId: session.currentTurnId ?? 'mock-running-turn',
              currentTurnStartedAtMs: session.currentTurnStartedAtMs ?? Date.now(),
            },
      );
    },
  ],
  [
    MockAction.ToggleSessionLoading,
    (ctx, { session }) => {
      ctx.updateSession({ isLoading: !session.isLoading });
    },
  ],
] satisfies readonly MockScenarioEntry[];

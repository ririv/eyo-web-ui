import { ExecStatus, ChatRenderItemType, type ChatRenderItem } from '@ririv/agent-ui';
import { sessionWithTurns } from '../../../appServer/runtime/session-turns';
import type { SessionStatePayload } from '../../../types';
import { MockAction } from '../actions';
import { mockPatchFromRenderItems, mockRenderItems } from '../fixtures';
import {
  delay,
  type MockScenarioContext,
  type MockScenarioEntry,
} from '../scenarios/scenarioContext';

type FullFlowItem = Extract<ChatRenderItem, {
  type: typeof ChatRenderItemType.Reasoning | typeof ChatRenderItemType.Exec | typeof ChatRenderItemType.AgentMessage;
}>;

async function simulateFullFlow(
  ctx: MockScenarioContext,
  threadId: string,
  turnId = `turn-${Date.now()}`,
) {
  const turnStartedAtMs = Date.now();
  console.log('[Mock] Starting full flow simulation...');
  const initial = ctx.getState().sessions[threadId];
  if (!initial) return;
  if (initial.currentTurnId !== turnId) {
    ctx.updateSession(sessionWithTurns(initial, [...initial.turns, {
      id: turnId, items: [], clientTurnId: null, rootTurnId: null, itemsView: 'full', status: 'inProgress', error: null,
      startedAt: Math.floor(turnStartedAtMs / 1000), completedAt: null, durationMs: null,
    }]), threadId);
  }
  const activeSession = () => {
    const session = ctx.getState().sessions[threadId];
    return session?.currentTurnId === turnId && session.turns.at(-1)?.status === 'inProgress'
      ? session : undefined;
  };
  const writeGeneratedItem = (session: SessionStatePayload, item: FullFlowItem) => {
    // 只投影本次生成的条目；整轮从界面数据重建会丢掉用户消息用于核对送达的 clientId。
    const patch = mockPatchFromRenderItems([{ ...item, turnId }]);
    const generated = patch.turns[0]?.items[0];
    if (!generated) throw new Error('Mock 流式条目未生成协议条目');
    const itemOverlays = { ...session.itemOverlays };
    const overlay = patch.itemOverlays[generated.id];
    if (overlay) itemOverlays[generated.id] = overlay;
    else delete itemOverlays[generated.id];
    ctx.updateSession({
      itemOverlays,
      turns: session.turns.map((turn) => {
        if (turn.id !== turnId) return turn;
        const items = turn.items.some((entry) => entry.id === generated.id)
          ? turn.items.map((entry) => entry.id === generated.id ? generated : entry)
          : [...turn.items, generated];
        return { ...turn, items };
      }),
    }, threadId);
  };
  // 定时输出只更新自己仍在运行的轮次，停止后不能把它重新唤醒。
  const appendItem = (item: FullFlowItem) => {
    const session = activeSession();
    if (session) writeGeneratedItem(session, item);
  };
  const updateItem = (id: string, update: (item: FullFlowItem) => FullFlowItem) => {
    const session = activeSession();
    if (!session) return;
    const item = mockRenderItems(session).find((entry): entry is FullFlowItem =>
      entry.turnId === turnId && entry.data.id === id &&
      (entry.type === ChatRenderItemType.Reasoning ||
        entry.type === ChatRenderItemType.Exec ||
        entry.type === ChatRenderItemType.AgentMessage));
    if (item) writeGeneratedItem(session, update(structuredClone(item)));
  };

  await delay(800);
  if (!activeSession()) return;
  const reasoningId = `reas-${Date.now()}`;
  appendItem({
    type: ChatRenderItemType.Reasoning,
    data: {
      id: reasoningId,
      summary: ['检查项目结构和构建入口'],
      content: 'Analyzing project structure...',
      isStreaming: true,
    },
  });

  await delay(1000);
  updateItem(reasoningId, (item) => {
    if (item.type === ChatRenderItemType.Reasoning) {
      item.data.summary = [...item.data.summary, '确认构建脚本并准备运行'];
      item.data.content += '\nIdentified build script in package.json. Proceeding to run build...';
    }
    return item;
  });

  await delay(1500);
  updateItem(reasoningId, (item) => {
    if (item.type === ChatRenderItemType.Reasoning) {
      item.data.isStreaming = false;
    }
    return item;
  });

  const execId = `exec-${Date.now()}`;
  appendItem({
    type: ChatRenderItemType.Exec,
    data: {
      id: execId,
      command: 'npm run build',
      status: ExecStatus.Running,
      output: 'Building project...\n',
      exitCode: null,
      durationMs: null,
    },
  });

  await delay(1000);
  updateItem(execId, (item) => {
    if (item.type === ChatRenderItemType.Exec) {
      item.data.output += '✔ Linting passed\n✔ Types checked\n';
    }
    return item;
  });

  await delay(1500);
  updateItem(execId, (item) => {
    if (item.type === ChatRenderItemType.Exec) {
      item.data.status = ExecStatus.Success;
      item.data.output += 'Build completed successfully.';
      item.data.exitCode = 0;
      item.data.durationMs = 2500;
    }
    return item;
  });

  const msgId = `msg-${Date.now()}`;
  appendItem({
    type: ChatRenderItemType.AgentMessage,
    data: {
      id: msgId,
      content: '',
      isStreaming: true,
      phase: 'final_answer',
    },
  });

  const responseText =
    'The build process finished successfully. All tests passed and the assets are ready for deployment.';
  for (let i = 0; i < responseText.length; i += 15) {
    await delay(150);
    if (!activeSession()) return;
    updateItem(msgId, (item) => {
      if (item.type === ChatRenderItemType.AgentMessage) {
        item.data.content += responseText.slice(i, i + 15);
      }
      return item;
    });
  }

  updateItem(msgId, (item) => {
    if (item.type === ChatRenderItemType.AgentMessage) {
      item.data.isStreaming = false;
      item.data.turnCompletedAtMs = Date.now();
    }
    return item;
  });

  await delay(500);
  const session = activeSession();
  if (session) {
    const completedAt = Date.now();
    ctx.updateSession(sessionWithTurns(session, session.turns.map((turn) => turn.id === turnId
      ? { ...turn, status: 'completed', completedAt: Math.floor(completedAt / 1000), durationMs: completedAt - turnStartedAtMs }
      : turn)), threadId);
  }
  console.log('[Mock] Full flow simulation completed.');
}

export function runFullFlowScenario(ctx: MockScenarioContext, threadId: string, turnId?: string) {
  void simulateFullFlow(ctx, threadId, turnId);
}

export const fullFlowScenario = [
  [
    MockAction.FullFlowSimulation,
    (ctx, { activeId }) => {
      runFullFlowScenario(ctx, activeId);
    },
  ],
] satisfies readonly MockScenarioEntry[];

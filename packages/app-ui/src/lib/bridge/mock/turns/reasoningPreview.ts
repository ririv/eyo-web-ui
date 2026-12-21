import type { AppServerTurn } from '@ririv/codex-api';
import * as m from '$lib/paraglide/messages.js';
import type { MockScenarioContext } from '../scenarios';

/** 单独演示同一思考事件的分段变化，不改变会话的真实运行标记。 */
export async function playReasoningPreview(
  ctx: Pick<MockScenarioContext, 'getState' | 'updateSession'>,
  threadId: string,
  delay: (ms: number) => Promise<unknown>,
  mode: 'summary' | 'stream',
) {
  const session = ctx.getState().sessions[threadId];
  if (!session) return;

  const turnId = mode === 'summary' ? 'mock-reasoning-summary-roll' : 'mock-reasoning-stream';
  const label = mode === 'summary' ? m.mock_reasoning_summary_roll() : m.mock_stream_reasoning();
  const itemId = `${turnId}-${crypto.randomUUID()}`;
  const startedAtMs = Date.now();
  const startedAt = Math.floor(startedAtMs / 1000);
  type Frame = { summary: string[]; content: string[] };
  const makeTurn = (frame: Frame, status: 'inProgress' | 'completed'): AppServerTurn => ({
    id: turnId,
    clientTurnId: null,
    rootTurnId: null,
    items: [
      {
        type: 'userMessage',
        id: `${turnId}-prompt`,
        clientId: null,
        content: [{ type: 'text', text: label, text_elements: [] }],
      },
      {
        type: 'reasoning', id: itemId, ...frame,
        startedAtMs,
        completedAtMs: status === 'completed' ? Date.now() : null,
      },
    ],
    itemsView: 'full',
    status,
    error: null,
    startedAt,
    completedAt: status === 'completed' ? Math.floor(Date.now() / 1000) : null,
    durationMs: null,
  });

  const summaryFrame = (summary: string[]): Frame => ({ summary, content: [] });
  const streamFrame = (content: string): Frame => ({
    summary: [],
    content: content ? [content] : [],
  });
  const first = mode === 'summary' ? summaryFrame(['阅读任务要求']) : streamFrame('');
  const oldPreview = session.turns.find((turn) => turn.id === turnId);
  const itemOverlays = { ...session.itemOverlays };
  for (const item of oldPreview?.items ?? []) delete itemOverlays[item.id];
  itemOverlays[itemId] = {
    streamLifecycle: { type: 'streaming' },
    reasoningTiming: { type: 'running', startedAtMs },
  };
  ctx.updateSession(
    {
      turns: [...session.turns.filter((turn) => turn.id !== turnId), makeTurn(first, 'inProgress')],
      itemOverlays,
    },
    threadId,
  );

  async function advance(after: number, frame: Frame, status: 'inProgress' | 'completed') {
    await delay(after);
    const current = ctx.getState().sessions[threadId];
    if (
      !current?.turns.some(
        (turn) => turn.id === turnId && turn.items.some((item) => item.id === itemId),
      )
    )
      return false;
    ctx.updateSession(
      {
        turns: current.turns.map((turn) => (turn.id === turnId ? makeTurn(frame, status) : turn)),
        itemOverlays: {
          ...current.itemOverlays,
          [itemId]: {
            streamLifecycle: { type: status === 'completed' ? 'completed' : 'streaming' },
            reasoningTiming: status === 'inProgress' ? { type: 'running', startedAtMs } : undefined,
          },
        },
      },
      threadId,
    );
    return true;
  }

  if (mode === 'summary') {
    const summaries = ['阅读任务要求，确认验收条件', '核对代码里的状态切换', '整理验证结果'];
    if (!(await advance(900, summaryFrame(summaries.slice(0, 1)), 'inProgress'))) return;
    if (!(await advance(900, summaryFrame(summaries.slice(0, 2)), 'inProgress'))) return;
    if (!(await advance(1100, summaryFrame(summaries), 'inProgress'))) return;
    await advance(950, summaryFrame(summaries), 'completed');
    return;
  }

  const content = m.mock_stream_reasoning_text();
  // 给结尾留出停顿，总时长约 6 秒，方便观察计时连续走秒。
  const finalPauseMs = 900;
  const frameDelayMs = Math.ceil((6_000 - finalPauseMs) / Math.max(1, Math.ceil(content.length / 3)));
  for (let end = 3; end < content.length + 3; end += 3) {
    if (!(await advance(frameDelayMs, streamFrame(content.slice(0, end)), 'inProgress'))) return;
  }
  // 留一小段时间确认计时继续走，完成后则锁定。
  // 相邻 HTML 节点会共享库的起点 ID，展开已完成的思考可手动复验。
  await advance(finalPauseMs, streamFrame(`${content}\n\n<div>16px</div><div>26px</div>`), 'completed');
}

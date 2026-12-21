import { sessionWithTurns } from '../../../appServer/runtime/session-turns';
import { randomId } from '@ririv/shared-kit';
import { sharedMessageStore } from '../../../stores/sharedMessageStore.svelte';
import * as m from '../../../paraglide/messages.js';
import { type SessionStatePayload } from '../../../types';
import type { MockUiState } from '$lib/bridge/mock/state';
import type {
  AppServerAgentMessageDeltaNotification,
  AppServerErrorNotification,
  AppServerItemStartedNotification,
  AppServerThreadItem,
  AppServerTurn,
} from '@ririv/codex-api';
import { type MockNotify } from '../rpc';

type ReplyDemoPhase = 'replying' | 'finalReplying' | 'retrying';
type ReplyDemoState = { phase: ReplyDemoPhase; turnId: string };
const MOCK_REPLYING_TURN_PREFIX = 'mock-replying-';
export function isMockReplyDemoTurn(turnId: string): boolean {
  return turnId.startsWith(MOCK_REPLYING_TURN_PREFIX);
}

export class MockReplyDemo {
  private readonly replyDemoTurns = new Map<string, ReplyDemoState>();

  stop() {
    const threadId = this.state.view.activeSessionId;
    if (!threadId) return;
    const demo = this.replyDemoTurns.get(threadId);
    const session = this.state.sessions[threadId];
    // 只结束当前会话的模拟回复，其他 Mock 轮次和会话保持原样。
    if (demo && session?.agentTurnRunning && session.currentTurnId === demo.turnId) {
      this.interruptMockReplyDemo(threadId, demo.turnId);
    }
  }

  private saveMockDemoTurns(
    threadId: string,
    session: SessionStatePayload,
    turns: AppServerTurn[],
  ) {
    this.state = {
      ...this.state,
      sessions: {
        ...this.state.sessions,
        [threadId]: sessionWithTurns(session, turns),
      },
    };
  }

  private streamMockDemoReply(
    threadId: string,
    turnId: string,
    text: string,
    phase: 'partial_answer' | 'final_answer',
  ): Extract<AppServerThreadItem, { type: 'agentMessage' }> {
    const item = {
      type: 'agentMessage',
      id: randomId(),
      text: '',
      phase,
      memoryCitation: null,
      moderation: null,
      delivery: null,
      questions: null,
    } as const;
    this.notifyV2Listeners('item/started', {
      threadId,
      turnId,
      item,
      startedAtMs: Date.now(),
    } satisfies AppServerItemStartedNotification);
    this.sendMockReplyDelta(threadId, turnId, item.id, text);
    return { ...item, text };
  }

  private sendMockReplyDelta(threadId: string, turnId: string, itemId: string, delta: string) {
    this.notifyV2Listeners('item/agentMessage/delta', {
      threadId,
      turnId,
      itemId,
      delta,
    } satisfies AppServerAgentMessageDeltaNotification);
  }

  private startMockDemoTurn(
    threadId: string,
    session: SessionStatePayload,
    prompt: string,
    turnId = randomId(),
  ): AppServerTurn {
    const turn: AppServerTurn = {
      id: turnId,
      clientTurnId: null,
      rootTurnId: null,
      status: 'inProgress',
      error: null,
      startedAt: Math.floor(Date.now() / 1000),
      completedAt: null,
      durationMs: null,
      items: [
        {
          type: 'userMessage',
          id: randomId(),
          clientId: null,
          content: [{ type: 'text', text: prompt, text_elements: [] }],
        },
      ],
      itemsView: 'full',
    };
    this.saveMockDemoTurns(threadId, session, [...session.turns, turn]);
    this.notifyV2Listeners('turn/started', { threadId, turn });
    return turn;
  }

  interruptMockReplyDemo(threadId: string, turnId: string) {
    const session = this.state.sessions[threadId];
    const current = session?.turns.at(-1);
    if (!session || current?.id !== turnId || current.status !== 'inProgress') return;
    const completedAt = Math.floor(Date.now() / 1000);
    const turn: AppServerTurn = {
      ...current,
      status: 'interrupted',
      completedAt,
      durationMs: current.startedAt === null ? null : (completedAt - current.startedAt) * 1000,
    };
    this.replyDemoTurns.delete(threadId);
    this.saveMockDemoTurns(threadId, session, [...session.turns.slice(0, -1), turn]);
    this.notifyV2Listeners('turn/completed', { threadId, turn });
  }

  private reportRetryDemoError(threadId: string, turnId: string) {
    this.notifyV2Listeners('error', {
      threadId,
      turnId,
      willRetry: true,
      error: {
        message: m.server_retry_mock_message(),
        codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: null } },
        additionalDetails: null,
        misalignment: null,
      },
    } satisfies AppServerErrorNotification);
  }

  setReplyDemoPhase(phase: ReplyDemoPhase) {
    const threadId = this.state.view.activeSessionId;
    if (!threadId) return;
    const session = this.state.sessions[threadId];
    if (!session) return;

    let turn: AppServerTurn;
    if (session.agentTurnRunning) {
      const demo = this.replyDemoTurns.get(threadId);
      const current = session.turns.at(-1);
      if (
        !demo ||
        current?.id !== demo.turnId ||
        session.currentTurnId !== demo.turnId ||
        current.status !== 'inProgress'
      ) {
        sharedMessageStore.info(m.mock_replying_requires_idle());
        return;
      }
      if (demo.phase === phase) return;
      turn = current;
    } else {
      turn = this.startMockDemoTurn(
        threadId,
        session,
        phase === 'finalReplying' ? m.mock_final_replying_prompt() : m.mock_replying_prompt(),
        `${MOCK_REPLYING_TURN_PREFIX}${randomId()}`,
      );
    }

    const last = turn.items.at(-1);
    const finalReply = last?.type === 'agentMessage' && last.phase === 'final_answer' ? last : null;
    if (phase === 'replying' && finalReply) {
      sharedMessageStore.info(m.mock_replying_requires_idle());
      return;
    }

    this.replyDemoTurns.set(threadId, { phase, turnId: turn.id });
    if (phase === 'retrying') {
      this.reportRetryDemoError(threadId, turn.id);
      return;
    }
    if (phase === 'finalReplying') {
      if (finalReply) {
        // 重试后仍是同一条最终回复，用原条目的增量恢复，不另外创建正文。
        const delta = m.mock_final_replying_resumed();
        const active = this.state.sessions[threadId];
        this.saveMockDemoTurns(threadId, active, [
          ...active.turns.slice(0, -1),
          {
            ...turn,
            items: [...turn.items.slice(0, -1), { ...finalReply, text: finalReply.text + delta }],
          },
        ]);
        this.sendMockReplyDelta(threadId, turn.id, finalReply.id, delta);
      } else {
        this.appendMockDemoReply(threadId, turn, m.mock_final_replying_text(), 'final_answer');
      }
      return;
    }

    // 过程回复可以继续产生新的非最终条目，轮次保持运行。
    const text = turn.items.some((item) => item.type === 'agentMessage')
      ? m.mock_replying_resumed()
      : m.mock_replying_partial();
    this.appendMockDemoReply(threadId, turn, text, 'partial_answer');
  }

  private appendMockDemoReply(
    threadId: string,
    turn: AppServerTurn,
    text: string,
    phase: 'partial_answer' | 'final_answer',
  ) {
    const reply = this.streamMockDemoReply(threadId, turn.id, text, phase);
    const active = this.state.sessions[threadId];
    this.saveMockDemoTurns(threadId, active, [
      ...active.turns.slice(0, -1),
      { ...turn, items: [...turn.items, reply] },
    ]);
  }

  constructor(
    private readonly getState: () => MockUiState,
    private readonly replaceState: (state: MockUiState) => void,
    private readonly notifyV2Listeners: MockNotify,
  ) {}

  private get state() {
    return this.getState();
  }

  private set state(state: MockUiState) {
    this.replaceState(state);
  }
}

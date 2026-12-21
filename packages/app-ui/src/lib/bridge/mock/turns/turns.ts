import type { ChatRenderItem } from '@ririv/agent-ui';
import type {
  AppServerCollaborationMode,
  AppServerTurn,
  AppServerTurnStartParams,
  AppServerTurnStartResponse,
  AppServerTurnSteerResponse,
  AppServerUserInput,
} from '@ririv/codex-api';
import { randomId } from '@ririv/shared-kit';
import { sessionWithTurns } from '../../../appServer/runtime/session-turns';
import * as m from '../../../paraglide/messages.js';
import { sharedMessageStore } from '../../../stores/sharedMessageStore.svelte';
import type { SessionStatePayload } from '../../../types';
import type { MockUiState } from '$lib/bridge/mock/state';
import { MockAction } from '../actions';
import { mockPatchFromRenderItems, mockRenderItems } from '../fixtures';
import { isMockReplyDemoTurn } from './replyDemo';
import { mockRpcRoutes, mockStringParam, type MockNotify } from '../rpc';
import {
  MOCK_CONVERSATION_RELAY_METHOD,
  runMockConversationRelay,
} from './conversationRelay';

interface MockTurnContext {
  getState: () => MockUiState;
  replaceState: (state: MockUiState) => void;
  notifyState: (state: MockUiState) => void;
  notify: MockNotify;
  updateSession: (patch: Partial<SessionStatePayload>, threadId: string) => void;
  debugTrigger: (action: MockAction) => void;
  interruptReply: (threadId: string, turnId: string) => void;
  hasPendingModel: (threadId: string) => boolean;
  applyCollaborationMode: (
    threadId: string, mode: AppServerTurnStartParams['collaborationMode'],
  ) => AppServerCollaborationMode['mode'];
  runFullFlow: (threadId: string, turnId: string) => void;
}

export class MockTurns {
  private failNextTurnStart = false;

  constructor(private readonly ctx: MockTurnContext) {}

  private get state() {
    return this.ctx.getState();
  }

  private set state(value: MockUiState) {
    this.ctx.replaceState(value);
  }

  failNextStart() {
    this.failNextTurnStart = true;
  }

  async sendMessage(threadId: string, text: string) {
    await this.appendUserMessage(threadId, text);
    window.setTimeout(() => this.ctx.debugTrigger(MockAction.StreamAgentMessage), 1000);
  }

  private async appendUserMessage(threadId: string, text: string, input: AppServerUserInput[] = []) {
    const turnStartedAtMs = Date.now();
    const imageUrls = input.flatMap((item) => item.type === 'image' && 'url' in item ? [item.url] : []);
    const userMsg: ChatRenderItem = {
      type: 'user_message',
      data: { id: turnStartedAtMs.toString(), content: text, turnStartedAtMs,
        ...(imageUrls.length > 0 ? { imageUrls } : {}) },
    };
    const session = this.state.sessions[threadId];
    if (!session) return;
    this.state = {
      ...this.state,
      sessions: {
        ...this.state.sessions,
        [threadId]: {
          ...session,
          ...mockPatchFromRenderItems([...mockRenderItems(session), userMsg]),
          currentTurnStartedAtMs: turnStartedAtMs,
        },
      },
    };
    this.ctx.notifyState(this.state);
  }

  private textFromInput(input: AppServerUserInput[] | undefined) {
    return (input ?? [])
      .filter((item): item is Extract<AppServerUserInput, { type: 'text' }> => item.type === 'text')
      .map((item) => item.text)
      .join('\n');
  }

  private skillNamesFromInput(input: AppServerUserInput[] | undefined) {
    return (input ?? [])
      .filter(
        (item): item is Extract<AppServerUserInput, { type: 'skill' }> => item.type === 'skill',
      )
      .map((item) => item.name);
  }
  async turnStart(
    params: AppServerTurnStartParams,
    options?: { completeBeforeReply: boolean },
  ): Promise<AppServerTurnStartResponse> {
    if (params.input.length > 0 && this.failNextTurnStart) {
      this.failNextTurnStart = false;
      throw new Error('Mock 发送消息失败');
    }
    const session = this.state.sessions[params.threadId];
    if (!session) throw new Error(`Mock 会话不存在: ${params.threadId}`);
    const mode = this.ctx.applyCollaborationMode(params.threadId, params.collaborationMode);
    if (params.environments != null) {
      session.sessionItem.primaryEnvironmentId = params.environments[0]?.environmentId ?? null;
    }

    const text = this.textFromInput(params.input);
    const skills = this.skillNamesFromInput(params.input);
    const isFirstTurn = mockRenderItems(session).length === 0;
    const displayText = skills.length > 0 ? `${text}\n\n[Skills: ${skills.join(', ')}]` : text;
    const startedAt = Math.floor(Date.now() / 1000);
    if (params.input.length > 0) {
      await this.appendUserMessage(params.threadId, displayText, params.input);
    }
    if (isFirstTurn && displayText.trim().length > 0) {
      const current = this.state.sessions[params.threadId];
      this.state = {
        ...this.state,
        sessions: {
          ...this.state.sessions,
          [params.threadId]: {
            ...current,
            sessionItem: {
              ...current.sessionItem,
              title: displayText.trim().split('\n', 1)[0].slice(0, 48),
            },
          },
        },
      };
      this.ctx.notifyState(this.state);
    }

    const sessionAfterInput = this.state.sessions[params.threadId];
    const inputTurn = params.input.length > 0 ? sessionAfterInput.turns.at(-1) : undefined;
    const turnId = inputTurn?.id ?? `mock-turn-${sessionAfterInput.turns.length + 1}`;
    const turnItems = (inputTurn?.items ?? []).map((item) =>
      item.type === 'userMessage'
        ? { ...item, clientId: params.clientUserMessageId ?? null }
        : item,
    );
    const turn: AppServerTurn = {
      id: turnId,
      // 运行状态和轮次一起写入，确保首条 Agent 事件前也可以立即停止。
      items: turnItems,
      clientTurnId: null,
      rootTurnId: null,
      itemsView: 'full',
      status: 'inProgress',
      error: null,
      startedAt,
      completedAt: null,
      durationMs: null,
    };
    this.ctx.updateSession({
      ...sessionWithTurns(sessionAfterInput, [...(inputTurn ? sessionAfterInput.turns.slice(0, -1) : sessionAfterInput.turns), turn]),
      sessionItem: {
        ...sessionAfterInput.sessionItem,
        recency: { at: startedAt, source: 'server' },
      },
    }, params.threadId);
    this.ctx.notify('turn/started', { threadId: params.threadId, turn });
    if (options?.completeBeforeReply) {
      const completed: AppServerTurn = {
        ...turn, status: 'completed', completedAt: startedAt, durationMs: 0,
      };
      const current = this.state.sessions[params.threadId];
      this.ctx.updateSession(
        sessionWithTurns(current, current.turns.map((item) => item.id === turnId ? completed : item)),
        params.threadId,
      );
      this.ctx.notify('turn/completed', { threadId: params.threadId, turn: completed });
    } else if (mode === 'plan') {
      setTimeout(() => this.completeProposedPlan(params.threadId, turn.id), 180);
    } else {
      this.ctx.runFullFlow(params.threadId, turnId);
    }
    return { turn };
  }

  private completeProposedPlan(threadId: string, turnId: string) {
    const session = this.state.sessions[threadId];
    if (!session) return;
    const turn = session.turns.find((row) => row.id === turnId);
    if (turn?.status !== 'inProgress') return;
    const item = { type: 'plan' as const, id: `${turn.id}-plan`, text: m.mock_proposed_plan() };
    const completed: AppServerTurn = {
      ...turn, status: 'completed', completedAt: Math.floor(Date.now() / 1000),
      durationMs: 0, items: [...turn.items, item],
    };
    this.ctx.updateSession(sessionWithTurns(session, session.turns.map((row) =>
      row.id === turn.id ? completed : row,
    )), threadId);
    this.ctx.notify('item/completed', { threadId, turnId: turn.id, item });
    this.ctx.notify('turn/completed', { threadId, turn: completed });
  }

  turnSteer(
    threadId: string, turnId: string, input: AppServerUserInput[], clientId: string | null,
  ): AppServerTurnSteerResponse {
    if (this.state.sessions[threadId]?.currentTurnId !== turnId) {
      throw new Error('Mock 插队必须指向当前运行轮次');
    }
    const item: Extract<AppServerTurn['items'][number], { type: 'userMessage' }> = {
      type: 'userMessage', id: randomId(), clientId, content: input,
    };
    // 回执先到，等模拟当前步骤完成后才推送消息；中途停止则不伪造历史。
    setTimeout(() => {
      const session = this.state.sessions[threadId];
      const turn = session?.turns.find((entry) => entry.id === turnId);
      if (turn?.status !== 'inProgress') return;
      const turns = session.turns.map((entry) =>
        entry.id === turnId ? { ...entry, items: [...entry.items, item] } : entry,
      );
      this.ctx.updateSession(sessionWithTurns(session, turns), threadId);
      this.ctx.notify('item/started', { threadId, turnId, item });
      this.ctx.notify('item/completed', { threadId, turnId, item });
    }, 1800);
    return { turnId };
  }
  async turnInterrupt(threadId: string, turnId: string) {
    if (isMockReplyDemoTurn(turnId)) {
      this.ctx.interruptReply(threadId, turnId);
      return;
    }
    const turn = this.state.sessions[threadId]?.turns.find((entry) => entry.id === turnId);
    if (!turn) throw new Error('Mock 会话缺少待停止的轮次');
    const completedAt = Math.floor(Date.now() / 1000);
    const interrupted: AppServerTurn = { ...turn, status: 'interrupted', completedAt };
    const session = this.state.sessions[threadId];
    this.ctx.updateSession({
      turns: session.turns.map((entry) => entry.id === turnId ? interrupted : entry),
      agentTurnRunning: false,
      currentTurnId: null,
      currentTurnStartedAtMs: null,
    }, threadId);
    this.ctx.notify('turn/completed', { threadId, turn: interrupted });
  }
  missCompletion(payload: unknown) {
    const threadId = typeof payload === 'string' ? payload : null;
    const session = threadId ? this.state.sessions[threadId] : undefined;
    const turn = session?.turns.at(-1);
    if (!threadId || !session || !turn || session.agentTurnRunning) {
      sharedMessageStore.info(m.mock_miss_turn_requires_completed());
      return;
    }
    const turnId = randomId();
    const startedAt = Math.floor(Date.now() / 1000);
    const started: AppServerTurn = {
      ...turn,
      id: turnId,
      status: 'inProgress',
      error: null,
      startedAt,
      completedAt: null,
      durationMs: null,
      items: [
        {
          type: 'userMessage',
          id: randomId(),
          clientId: null,
          content: [{ type: 'text', text: m.mock_reconcile_prompt(), text_elements: [] }],
        },
      ],
    };
    const completed: AppServerTurn = {
      ...started,
      status: 'completed',
      completedAt: startedAt,
      durationMs: 100,
      items: [
        ...started.items,
        {
          type: 'agentMessage',
          id: randomId(),
          text: m.mock_reconcile_reply(),
          phase: 'final_answer',
          memoryCitation: null,
          moderation: null,
          delivery: null,
          questions: null,
        },
      ],
    };
    // 模拟后端已经持久化完成，只让页面收到开始通知。
    this.state = {
      ...this.state,
      sessions: {
        ...this.state.sessions,
        [threadId]: sessionWithTurns(session, [...session.turns, completed]),
      },
    };
    this.ctx.notify('turn/started', { threadId, turn: started });
    return;
  }

  readonly rpc = mockRpcRoutes([
    [MOCK_CONVERSATION_RELAY_METHOD, () => runMockConversationRelay(this.ctx)],
    [
      'turn/start',
      async (params) => {
        if (this.ctx.hasPendingModel(mockStringParam(params, 'threadId')))
          throw new Error('请先完成下一轮模型切换');
        return await this.turnStart(params as AppServerTurnStartParams);
      },
    ],
    [
      'turn/interrupt',
      async (params) => {
        await this.turnInterrupt(
          mockStringParam(params, 'threadId'),
          mockStringParam(params, 'turnId'),
        );
        return {};
      },
    ],
    [
      'turn/steer',
      async (params) => {
        return this.turnSteer(
          mockStringParam(params, 'threadId'),
          mockStringParam(params, 'expectedTurnId'),
          (params?.input ?? []) as AppServerUserInput[],
          typeof params?.clientUserMessageId === 'string' ? params.clientUserMessageId : null,
        );
      },
    ],
  ]);
}

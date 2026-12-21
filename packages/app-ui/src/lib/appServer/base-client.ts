import { RuntimeRenderEventType, type EnvironmentConnectionStatus, type SessionSnapshot, type SessionListItem } from '../types';
import { createSessionState } from '../stores/sessionState';
import { transport } from './runtime/dispatcher';
import { flushBufferedV2Notifications } from './runtime/notification-router';
import { BridgeConnectionPhase, bridgeConnection } from '../stores/bridgeConnection.svelte';
import { appPlatform } from '../stores/appPlatform.svelte';
import type { MockAction } from '../bridge/mock/actions';
import type {
  AppServerInitializeParams,
  AppServerInitializeResponse,
  AppServerThread,
  AppServerThreadListResponse,
  AppServerThreadStatus,
  AppServerTurn,
} from '@ririv/codex-api';
import {
  mergeTurnsById,
  prependTurnsById,
  sessionAfterThreadResume,
  sessionWithTurns,
  sessionWithStartedTurn,
} from './runtime/session-turns';
import { sessionItemFromThread } from './runtime/session-index';
import { preserveSessionRecency } from './runtime/session-recency';
import { reconcilePendingInteractions } from './runtime/reconcile-interactions';
import { reconcileThreadTurns } from './runtime/reconcile-turns';
import { restorePendingInteractions } from './runtime/restore-interactions';
import { RESTORE_INTERACTIONS_METHOD } from '$lib/hostInteractionSnapshot';
import { createSubagentIndex } from './runtime/subagent-index';
import type { ThreadSearchParams } from '@ririv/codex-api/generated/v2/ThreadSearchParams';
import type { ThreadSearchPartial } from './runtime/thread-search';
import { appUiTools, REGISTER_APP_UI_TOOLS } from './runtime/app-ui-tools';
import { fullSessionPublication, replaceClientSessions, type SessionPublication } from './runtime/state-publication';
import { createThreadSelection } from '$lib/navigation/threadSelection.svelte';

export const BRIDGE_CONTEXT_KEY = Symbol('bridge');

/**
 * 核心基础类：处理通信管道、状态同步与生命周期
 */
export class BaseClient {
  public sessionSnapshot: SessionSnapshot | null = null;
  protected listeners: Set<(state: SessionSnapshot, publication: SessionPublication) => void> = new Set();
  protected bootstrapPromise: Promise<SessionSnapshot> | null = null;
  private attachPromise: Promise<AppServerInitializeResponse> | null = null;
  private foregroundReconcile: Promise<void> | null = null;
  private baseSessionIds = new Set<string>();
  private workspaceSessionItems = new Map<string, SessionListItem>();
  private codexHome: string | null = null;
  private sessionDeletionListeners = new Set<(threadId: string) => void>();
  private projectChangeListeners = new Set<() => void>();
  private backgroundTerminalRefreshVersions = new Map<string, number>();
  readonly subagents = createSubagentIndex({
    rpc: (method, params) => this.rpc(method, params),
    find: (id) => this.sessionSnapshot?.[id]?.sessionItem,
    insert: (threads) => this.insertDiscoveredThreads(threads),
    readLiveState: (id) => Promise.all([
      this.restoreThreadInteractions([id]),
      this.reconcileSessionTurns(id),
    ]),
  });

  constructor(
    readonly navigation = createThreadSelection(),
  ) {}

  onSessionDeleted(listener: (threadId: string) => void) {
    this.sessionDeletionListeners.add(listener);
    return () => this.sessionDeletionListeners.delete(listener);
  }

  onProjectsChanged(listener: () => void) {
    this.projectChangeListeners.add(listener);
    return () => { this.projectChangeListeners.delete(listener); };
  }

  projectsChanged() {
    this.projectChangeListeners.forEach((listener) => listener());
  }

  updateSessionProject(threadId: string, projectId: string | null) {
    const item = this.workspaceSessionItems.get(threadId);
    if (item) this.workspaceSessionItems.set(threadId, { ...item, projectId });
    const current = this.sessionSnapshot?.[threadId];
    if (!current || !this.sessionSnapshot) return;
    this.sessionSnapshot = {
      ...this.sessionSnapshot,
      [threadId]: { ...current, sessionItem: { ...current.sessionItem, projectId } },
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [threadId] });
  }

  sessionDeleted(threadId: string) {
    this.backgroundTerminalRefreshVersions.delete(threadId);
    this.sessionDeletionListeners.forEach((listener) => listener(threadId));
    this.removeSession(threadId);
  }

  updateSessionExecutionEnvironment(threadId: string, primaryEnvironmentId: string) {
    const item = this.workspaceSessionItems.get(threadId);
    if (item) this.workspaceSessionItems.set(threadId, { ...item, primaryEnvironmentId });
    const current = this.sessionSnapshot?.[threadId];
    if (!current || !this.sessionSnapshot || current.sessionItem.primaryEnvironmentId === primaryEnvironmentId)
      return;
    this.sessionSnapshot = {
      ...this.sessionSnapshot,
      [threadId]: { ...current, sessionItem: { ...current.sessionItem, primaryEnvironmentId } },
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [threadId] });
  }

  updateSessionEnvironmentConnection(threadId: string, environmentConnection: EnvironmentConnectionStatus | null) {
    const current = this.sessionSnapshot?.[threadId];
    if (!current || !this.sessionSnapshot || (current.environmentConnection ?? null) === environmentConnection) return;
    this.sessionSnapshot = { ...this.sessionSnapshot, [threadId]: { ...current, environmentConnection } };
    this.publishCurrentState({ type: 'sessions', threadIds: [threadId] });
  }

  getCodexHome(): string {
    if (this.codexHome === null) throw new Error('app-server 尚未完成 initialize');
    return this.codexHome;
  }

  getPlatformOs(): string {
    return appPlatform.os;
  }

  // --- 状态订阅与更新 ---

  subscribe(callback: (state: SessionSnapshot, publication: SessionPublication) => void) {
    this.listeners.add(callback);
    if (this.sessionSnapshot) callback(this.sessionSnapshot, fullSessionPublication);
    return () => {
      this.listeners.delete(callback);
    };
  }

  notify(newState: SessionSnapshot) {
    this.replaceState(this.mergeIncomingState(newState));
  }

  // 已确认的局部状态变更不能经过启动快照合并，否则加载中的旧 pending 会被保留。
  replaceState(state: SessionSnapshot, publication: SessionPublication = fullSessionPublication) {
    this.sessionSnapshot = state;
    this.publishState(state, publication);
    flushBufferedV2Notifications();
  }

  publishCurrentState(publication: SessionPublication = fullSessionPublication) {
    if (!this.sessionSnapshot) return;
    this.publishState(this.sessionSnapshot, publication);
  }

  replaceWorkspaceSessionItems(items: SessionListItem[]) {
    const previousWorkspaceSessionIds = new Set(this.workspaceSessionItems.keys());
    this.workspaceSessionItems = new Map(items.map((item) => [item.threadId, item]));
    if (!this.sessionSnapshot) return;
    const sessions = { ...this.sessionSnapshot };
    for (const threadId of previousWorkspaceSessionIds) {
      if (!this.baseSessionIds.has(threadId)) delete sessions[threadId];
    }
    this.sessionSnapshot = this.mergeWorkspaceSessionItems(sessions);
    this.publishCurrentState();
  }

  private publishState(state: SessionSnapshot, publication: SessionPublication) {
    // 迟到的本地状态不能把已断开的嵌入式后端重新标成就绪。
    if (
      bridgeConnection.phase !== BridgeConnectionPhase.EmbeddedBackendDisconnected &&
      bridgeConnection.phase !== BridgeConnectionPhase.EmbeddedBackendStartupFailed
    ) {
      bridgeConnection.setPhase(BridgeConnectionPhase.Ready);
    }
    this.listeners.forEach((l) => l(state, publication));
  }

  applyTurns(payload: {
    threadId: string;
    turns: AppServerTurn[];
    nextCursor: string | null;
    hasMoreHistory: boolean;
  }) {
    if (!this.sessionSnapshot) return;
    const session = this.sessionSnapshot[payload.threadId];
    if (!session) return;
    this.sessionSnapshot = {
      ...this.sessionSnapshot,
      [payload.threadId]: {
        ...session,
        turns: prependTurnsById(session.turns, payload.turns),
        historyCursor: payload.nextCursor,
        hasMoreHistory: payload.hasMoreHistory,
      },
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [payload.threadId] });
  }

  async refreshBackgroundTerminals(threadId: string) {
    const version = (this.backgroundTerminalRefreshVersions.get(threadId) ?? 0) + 1;
    this.backgroundTerminalRefreshVersions.set(threadId, version);
    const response = await this.rpc<{
      data: Array<{ itemId: string; processId: string; command: string }>;
      nextCursor: string | null;
    }>('thread/backgroundTerminals/list', { threadId, cursor: null, limit: null });
    if (this.backgroundTerminalRefreshVersions.get(threadId) !== version) return;
    const state = this.sessionSnapshot;
    const session = state?.[threadId];
    if (!state || !session) return;
    if (response.data.length === session.activeBackgroundTasks.length && response.data.every((terminal, index) => {
      const task = session.activeBackgroundTasks[index];
      return terminal.processId === task.id && terminal.itemId === task.itemId && terminal.command === task.command;
    })) return;
    const previousTasks = new Map(session.activeBackgroundTasks.map((task) => [task.id, task]));
    this.sessionSnapshot = {
      ...state,
      [threadId]: {
        ...session,
        activeBackgroundTasks: response.data.map((terminal) => ({
          id: terminal.processId,
          itemId: terminal.itemId,
          command: terminal.command,
          output: previousTasks.get(terminal.processId)?.output,
        })),
      },
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [threadId] });
  }

  replaceTurns(payload: {
    threadId: string;
    turns: AppServerTurn[];
    nextCursor: string | null;
    hasMoreHistory: boolean;
  }) {
    if (!this.sessionSnapshot) return;
    const session = this.sessionSnapshot[payload.threadId];
    if (!session) return;
    this.sessionSnapshot = {
      ...this.sessionSnapshot,
      [payload.threadId]: {
        ...sessionWithTurns(session, mergeTurnsById(payload.turns, session.turns)),
        historyCursor: payload.nextCursor,
        hasMoreHistory: payload.hasMoreHistory,
        isLoading: false,
      },
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [payload.threadId] });
  }

  async refreshThreadTurns(threadId: string) {
    const response = await this.rpc<{
      data: AppServerTurn[];
      nextCursor: string | null;
    }>('thread/turns/list', {
      threadId,
      cursor: null,
      limit: null,
      sortDirection: 'desc',
      itemsView: 'full',
    });
    this.replaceTurns({
      threadId,
      turns: [...response.data].reverse(),
      nextCursor: response.nextCursor,
      hasMoreHistory: response.nextCursor !== null,
    });
    return response;
  }

  applyStartedTurn(threadId: string, turn: AppServerTurn) {
    if (!this.sessionSnapshot) return;
    const session = this.sessionSnapshot[threadId];
    if (!session) return;
    this.sessionSnapshot = {
      ...this.sessionSnapshot,
      [threadId]: sessionWithStartedTurn(session, turn),
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [threadId] });
  }

  applyResumedThreadStatus(
    threadId: string,
    status: AppServerThreadStatus,
    capability?: Pick<SessionListItem, 'canAcceptDirectInput' | 'primaryEnvironmentId'>,
  ) {
    if (!this.sessionSnapshot) return;
    const session = this.sessionSnapshot[threadId];
    if (!session) return;
    this.sessionSnapshot = {
      ...this.sessionSnapshot,
      [threadId]: sessionAfterThreadResume(
        capability ? { ...session, sessionItem: { ...session.sessionItem, ...capability } } : session,
        status,
      ),
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [threadId] });
  }

  upsertSessionItem(item: SessionListItem) {
    if (!this.sessionSnapshot) return;
    const current = this.sessionSnapshot[item.threadId];
    this.baseSessionIds.add(item.threadId);
    this.sessionSnapshot = {
      ...this.sessionSnapshot,
      [item.threadId]: current
        ? { ...current, sessionItem: preserveSessionRecency(current.sessionItem, { ...current.sessionItem, ...item }) }
        : createSessionState(item),
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [item.threadId] });
  }

  private insertDiscoveredThreads(threads: AppServerThread[]) {
    if (!this.sessionSnapshot) return;
    const fresh = threads.filter((thread) => !this.sessionSnapshot?.[thread.id]);
    if (fresh.length === 0) return;
    const sessions = { ...this.sessionSnapshot };
    for (const thread of fresh) {
      sessions[thread.id] = {
        ...createSessionState(sessionItemFromThread(thread)),
        agentTurnRunning: thread.status.type === 'active',
      };
      this.baseSessionIds.add(thread.id);
    }
    this.replaceState(sessions, {
      type: 'sessions',
      threadIds: fresh.map((thread) => thread.id),
    });
  }

  removeSession(threadId: string) {
    this.navigation.forget(threadId);
    if (!this.sessionSnapshot?.[threadId]) return;
    const sessions = { ...this.sessionSnapshot };
    delete sessions[threadId];
    this.baseSessionIds.delete(threadId);
    this.workspaceSessionItems.delete(threadId);
    this.sessionSnapshot = sessions;
    this.publishCurrentState({ type: 'sessions', threadIds: [threadId] });
  }

  setSessionPinned(threadId: string, pinned: boolean) {
    const session = this.sessionSnapshot?.[threadId];
    if (!this.sessionSnapshot || !session) return;
    this.sessionSnapshot = {
      ...this.sessionSnapshot,
      [threadId]: {
        ...session,
        sessionItem: { ...session.sessionItem, pinned },
      },
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [threadId] });
  }

  updateSessionTitle(threadId: string, title: string) {
    const session = this.sessionSnapshot?.[threadId];
    if (!this.sessionSnapshot || !session) return;
    this.sessionSnapshot = {
      ...this.sessionSnapshot,
      [threadId]: {
        ...session,
        sessionItem: { ...session.sessionItem, title },
      },
    };
    this.publishCurrentState({ type: 'sessions', threadIds: [threadId] });
  }

  protected mergeIncomingState(newState: SessionSnapshot): SessionSnapshot {
    if (!this.sessionSnapshot) return this.mergeWorkspaceSessionItems(newState);
    const sessions = { ...newState };
    for (const [threadId, incoming] of Object.entries(newState)) {
      const currentSession = this.sessionSnapshot[threadId];
      if (!currentSession) continue;
      const sessionItem = preserveSessionRecency(currentSession.sessionItem, incoming.sessionItem);
      const incomingSession = sessionItem === incoming.sessionItem ? incoming : { ...incoming, sessionItem };
      sessions[threadId] = incomingSession;
      const currentHasTurns = currentSession.turns.length > 0;
      const incomingHasTurns = incomingSession.turns.length > 0;
      const currentHasConversationHistory = currentHasTurns;
      const incomingHasConversationHistory = incomingHasTurns;
      const hasPendingInteraction = currentSession.pendingInteractions.length > 0;
      // 切换提示由前端记录，宿主提供完整历史时也不会包含这些提示。
      const modelBoundary = incomingSession.modelBoundary ?? currentSession.modelBoundary;
      const subagentReplyActivity =
        incomingSession.subagentReplyActivity?.turnId === incomingSession.currentTurnId
          ? incomingSession.subagentReplyActivity
          : currentSession.subagentReplyActivity?.turnId === incomingSession.currentTurnId
            ? currentSession.subagentReplyActivity
            : undefined;
      if (
        incomingHasConversationHistory ||
        (!currentSession.isLoading && !currentHasConversationHistory && !hasPendingInteraction)
      ) {
        const retainedModelSwitches = currentSession.runtimeRenderEvents.filter(
          (event) => event.type === RuntimeRenderEventType.ModelSwitch &&
            !incomingSession.runtimeRenderEvents.some(
              (incoming) => incoming.type === event.type && incoming.data.id === event.data.id,
            ),
        );
        if (modelBoundary !== incomingSession.modelBoundary || retainedModelSwitches.length > 0 ||
            subagentReplyActivity !== incomingSession.subagentReplyActivity) {
          sessions[threadId] = {
            ...incomingSession,
            modelBoundary,
            subagentReplyActivity,
            runtimeRenderEvents: [...incomingSession.runtimeRenderEvents, ...retainedModelSwitches],
          };
        }
        continue;
      }
      const currentRuntimeRenderEventKeys = new Set(
        currentSession.runtimeRenderEvents.map((item) => `${item.type}:${item.data.id}`),
      );
      sessions[threadId] = {
        ...incomingSession,
        modelBoundary,
        turns: currentHasTurns && !incomingHasTurns ? currentSession.turns : incomingSession.turns,
        runtimeRenderEvents: [
          ...currentSession.runtimeRenderEvents,
          ...incomingSession.runtimeRenderEvents.filter(
            (event) => !currentRuntimeRenderEventKeys.has(`${event.type}:${event.data.id}`),
          ),
        ],
        turnOverlays: {
          ...currentSession.turnOverlays,
          ...incomingSession.turnOverlays,
        },
        itemOverlays: {
          ...currentSession.itemOverlays,
          ...incomingSession.itemOverlays,
        },
        historyCursor: currentSession.historyCursor,
        hasMoreHistory: currentSession.hasMoreHistory,
        pendingInteractions: currentSession.pendingInteractions,
        agentTurnRunning: currentSession.agentTurnRunning,
        currentTurnId: currentSession.currentTurnId,
        currentTurnStartedAtMs: currentSession.currentTurnStartedAtMs,
        subagentReplyActivity: currentSession.subagentReplyActivity,
        mcpStartupStatus: currentSession.mcpStartupStatus,
        environmentConnection: currentSession.environmentConnection,
        activeBackgroundTasks: currentSession.activeBackgroundTasks,
        tokenUsage: currentSession.tokenUsage,
        isLoading: currentSession.isLoading && !currentHasConversationHistory,
      };
    }
    return this.mergeWorkspaceSessionItems(sessions);
  }

  private mergeWorkspaceSessionItems(state: SessionSnapshot): SessionSnapshot {
    const sessions = { ...state };
    for (const item of this.workspaceSessionItems.values()) {
      const current = sessions[item.threadId] ?? this.sessionSnapshot?.[item.threadId];
      sessions[item.threadId] = current
        ? { ...current, sessionItem: preserveSessionRecency(current.sessionItem, { ...current.sessionItem, ...item }) }
        : createSessionState(item);
    }
    return sessions;
  }

  // --- 核心 RPC 转发 ---

  rpc<TResponse = unknown>(method: string, params?: Record<string, unknown>) {
    return transport.callV2<TResponse>(method, params);
  }

  startThreadSearch(params: ThreadSearchParams, onPartial: ThreadSearchPartial) {
    return transport.startThreadSearch(params, onPartial);
  }

  /** Mock 场景与后续 RPC 必须共用客户端的 transport，避免热更新后读写不同实例。 */
  debugTrigger(action: MockAction, payload?: unknown) {
    if (!transport.debugTrigger) throw new Error('当前连接不支持 Mock 场景');
    transport.debugTrigger(action, payload);
  }

  initialize(params: AppServerInitializeParams): Promise<AppServerInitializeResponse> {
    return this.rpc('initialize', params) as Promise<AppServerInitializeResponse>;
  }

  /** 只确认服务连接就绪，不加载或替换聊天状态。 */
  attachToAppServer(): Promise<AppServerInitializeResponse> {
    if (this.attachPromise) return this.attachPromise;
    this.attachPromise = this.rpc<AppServerInitializeResponse>('ext/client/attach', {
      clientInfo: { name: 'app-ui', version: '0.0.1', title: 'Eyo' },
      capabilities: {
        experimentalApi: true,
        requestAttestation: false,
        optOutNotificationMethods: null,
      },
    }).then(async (response) => {
      await this.rpc(REGISTER_APP_UI_TOOLS, { tools: appUiTools.specs() });
      return response;
    }).finally(() => {
      this.attachPromise = null;
    });
    return this.attachPromise;
  }

  restoreThreadInteractions(threadIds: string[]) {
    return restorePendingInteractions(threadIds, (ids) =>
      this.rpc(RESTORE_INTERACTIONS_METHOD, { threadIds: ids }),
    );
  }

  bootstrap(): Promise<SessionSnapshot> {
    if (this.bootstrapPromise) return this.bootstrapPromise;
    bridgeConnection.setPhase(BridgeConnectionPhase.WaitingForInitialState);
    this.bootstrapPromise = this.attachToAppServer()
      .then(async (response) => {
        await reconcilePendingInteractions((requests) =>
          this.rpc('ext/interaction/check', { requests }),
        );
        return this.buildInitialState(response);
      })
      .then(async (state) => {
        this.notify(state);
        await this.reconcileSessions('bootstrap');
        return this.sessionSnapshot ?? state;
      })
      .finally(() => {
        this.bootstrapPromise = null;
      });
    return this.bootstrapPromise;
  }

  /** 前台恢复只读取与当前界面相关的状态，不调用启动或发送入口。 */
  reconcileOnForeground(): Promise<void> {
    if (this.bootstrapPromise) return this.bootstrapPromise.then(() => undefined);
    if (!this.sessionSnapshot || bridgeConnection.phase === BridgeConnectionPhase.EmbeddedBackendDisconnected) {
      return Promise.resolve();
    }
    if (!this.foregroundReconcile) {
      this.foregroundReconcile = reconcilePendingInteractions((requests) =>
        this.rpc('ext/interaction/check', { requests }),
      ).then(() => this.reconcileSessions('foreground')).finally(() => {
        this.foregroundReconcile = null;
      });
    }
    return this.foregroundReconcile;
  }

  private async reconcileSessions(source: 'bootstrap' | 'foreground') {
    const state = this.sessionSnapshot;
    if (!state) return;
    const selectedThreadId = this.navigation.activeThreadId;
    if (source === 'foreground' && selectedThreadId) {
      await this.subagents.refresh(selectedThreadId);
    }
    const all = Object.values(this.sessionSnapshot ?? {});
    const sessions = all.filter((session) => session.agentTurnRunning ||
      session.pendingInteractions.length > 0 || (source === 'bootstrap'
        ? session.turns.length > 0
        : session.sessionItem.threadId === this.navigation.activeThreadId));
    const threadIds = (source === 'bootstrap' ? all : sessions).map((session) => session.sessionItem.threadId);
    if (threadIds.length === 0) return;
    await this.restoreThreadInteractions(threadIds);
    await Promise.all(sessions.map(({ sessionItem: { threadId } }) => this.reconcileSessionTurns(threadId)));
  }

  private reconcileSessionTurns(threadId: string) {
    return reconcileThreadTurns(threadId, {
      rpc: (method, params) => this.rpc(method, params),
      session: (id) => this.sessionSnapshot?.[id],
      replace: (id, reconciled) => {
        if (!this.sessionSnapshot?.[id]) return;
        replaceClientSessions(this, this.sessionSnapshot, [[id, reconciled]]);
      },
    });
  }

  private async buildInitialState(initialize: AppServerInitializeResponse): Promise<SessionSnapshot> {
    this.codexHome = initialize.codexHome;
    appPlatform.set(initialize.platformOs);
    const defaultWorkspace = defaultWorkspaceFromCodexHome(initialize.codexHome);
    const threads = await this.listThreadsByCwd(defaultWorkspace);
    const threadById = new Map(threads.map((thread) => [thread.id, thread]));

    this.baseSessionIds = new Set(threadById.keys());

    return Object.fromEntries(
      [...threadById.values()].map((thread) => {
        const item = sessionItemFromThread(thread);
        return [
          item.threadId,
          {
            ...createSessionState(item),
            agentTurnRunning: thread.status.type === 'active',
          },
        ];
      }),
    );
  }

  private async listThreadsByCwd(cwd: string): Promise<AppServerThread[]> {
    const threads: AppServerThread[] = [];
    let cursor: string | null = null;
    do {
      const response: AppServerThreadListResponse = await this.rpc<AppServerThreadListResponse>(
        'thread/list',
        {
          cursor,
          limit: 100,
          sortKey: 'recency_at',
          sortDirection: 'desc',
          archived: false,
          cwd,
          useStateDbOnly: true,
        },
      );
      threads.push(...response.data);
      cursor = response.nextCursor;
    } while (cursor !== null);
    return threads;
  }
}

export function defaultWorkspaceFromCodexHome(codexHome: string): string {
  const separator = codexHome.includes('\\') && !codexHome.includes('/') ? '\\' : '/';
  const normalized = codexHome.replace(/[\\/]+$/, '');
  const splitAt = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
  const base = splitAt > 0 ? normalized.slice(0, splitAt) : splitAt === 0 ? separator : normalized;
  return `${base.endsWith(separator) ? base : `${base}${separator}`}workspace`;
}

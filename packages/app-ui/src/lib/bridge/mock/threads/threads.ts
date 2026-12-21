import type {
  ThreadSearchPartial,
  ThreadSearchRequest,
} from '../../../appServer/runtime/thread-search';
import type { ThreadSearchParams } from '@ririv/codex-api/generated/v2/ThreadSearchParams';
import { DEFAULT_NEW_CONVERSATION_PERMISSION, type ConversationPermissionMode } from '@ririv/codex-api-adapter';
import type { ThreadSettings } from '@ririv/codex-api/generated/v2/ThreadSettings';
import { ChatRenderItemType } from '@ririv/agent-ui';
import { m } from '$lib/paraglide/messages';
import type { SessionStatePayload } from '../../../types';
import type { MockUiState } from '$lib/bridge/mock/state';
import { MockProjects } from './projects';
import { projectItem } from '../../../appServer/api/projects';
import type {
  AppServerThreadStartParams,
  AppServerThreadStartResponse,
  AppServerThreadForkParams,
  AppServerThreadForkResponse,
  AppServerThread,
  AppServerThreadListParams,
} from '@ririv/codex-api';
import { createMockSession, mockPatchFromRenderItems } from '../fixtures';
import { mockRpcRoutes, mockStringParam, type MockNotify } from '../rpc';
import type { MockModels } from '../settings/models';
import { MockThreadHistory } from './threadHistory';
import { listMockThreads, mockPermissionSnapshot, mockProtocolThread } from './threadReadModel';
import { MockBackgroundTerminals } from '../backgroundTerminals/backgroundTerminalActivity';
import type { MockComposerFailure } from './composerFeedback';
import type { ThreadSection } from '@ririv/codex-api/generated/v2/ThreadSection';
import type { ThreadSectionCreateParams } from '@ririv/codex-api/generated/v2/ThreadSectionCreateParams';
import type { ThreadSectionMoveParams } from '@ririv/codex-api/generated/v2/ThreadSectionMoveParams';
import { isPinnedSection } from '../../../appServer/runtime/session-index';

export class MockThreads {
  private nextThreadSequence = 1;

  private completedDemoScheduled = false;
  private delayNextSessionAction = false;

  private projects = new MockProjects();

  private archivedSessions: Record<string, SessionStatePayload> = {};
  private sections: ThreadSection[] = [];
  private threadSectionIds = new Map<string, string>();
  private archiveFailureDemo: {
    page: 'initial' | 'pagination';
    stage: 'armed' | 'retry';
  } | null = null;

  createComposerFailureDemo(failure: MockComposerFailure) {
    const now = Date.now();
    const threadId = `mock-composer-demo-${now}-${this.nextThreadSequence++}`;
    const turnId = `${threadId}-turn`;
    const session = createMockSession(
      threadId,
      m.mock_composer_feedback_thread(),
      new Date(now).toISOString(),
      [{
        type: ChatRenderItemType.UserMessage,
        turnId,
        data: { id: `${turnId}-user`, content: m.mock_chat_retry_message(), turnStartedAtMs: now },
      }],
      '/mock/workspace',
      { type: 'root' },
      { type: 'none' },
    );
    if (failure === 'continue') session.turns[0].status = 'interrupted';
    if (failure === 'interrupt' || failure === 'edit-queue') {
      session.turns[0].status = 'inProgress';
      session.agentTurnRunning = true;
      session.currentTurnId = turnId;
      session.currentTurnStartedAtMs = now;
    }
    this.models.threadModelContexts.set(threadId, this.models.defaultModelContext());
    this.state = { ...this.state, sessions: { ...this.state.sessions, [threadId]: session } };
    return threadId;
  }

  private prepareArchiveFailureDemo(page: 'initial' | 'pagination') {
    const now = Date.now();
    for (const [index, title] of ['Fibonacci Calculation', 'Git Tutorial', 'Weekend Notes'].entries()) {
      const id = `mock-archived-feedback-${index}`;
      this.models.threadModelContexts.set(id, this.models.defaultModelContext());
      this.archivedSessions[id] = createMockSession(
        id, title, new Date(now - index * 1000).toISOString(), [], '/mock/workspace',
        { type: 'root' }, { type: 'none' },
      );
    }
    this.archiveFailureDemo = { page, stage: 'armed' };
  }

  private createInitialHistoryFailureDemo() {
    const now = Date.now();
    const threadId = `mock-history-demo-${now}-${this.nextThreadSequence++}`;
    const session = createMockSession(
      threadId,
      m.mock_chat_history_demo_title(),
      new Date(now).toISOString(),
      [],
      '/mock/workspace',
      { type: 'root' },
      { type: 'none' },
    );
    const { turns } = mockPatchFromRenderItems([
      {
        type: ChatRenderItemType.UserMessage,
        data: { id: `${threadId}-user`, content: m.mock_chat_history_demo_prompt() },
      },
      {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: `${threadId}-agent`,
          content: m.mock_chat_history_demo_reply(),
          phase: 'final_answer',
          isStreaming: false,
        },
      },
    ]);
    this.history.prepareInitialReadFailure(threadId, turns);
    this.models.threadModelContexts.set(threadId, this.models.defaultModelContext());
    // 这里只注册会话元数据。正式的打开流程由客户端在失败已挂好后发起。
    this.state = { ...this.state, sessions: { ...this.state.sessions, [threadId]: session } };
    return { threadId };
  }

  async loadSession(_threadId: string): Promise<undefined> {
    return undefined;
  }

  async createNewSession(path?: string) {
    const id = `thread-${Date.now()}`;
    this.models.threadModelContexts.set(id, this.models.defaultModelContext());
    const cwd = path ?? '/mock/workspace';
    this.state = {
      ...this.state,
      view: { ...this.state.view, activeSessionId: id },
      sessions: {
        ...this.state.sessions,
        [id]: createMockSession(
          id,
          'New Chat',
          'Just now',
          [],
          cwd,
          { type: 'root' },
          { type: 'none' },
        ),
      },
    };
    this.notifyListeners(this.state);
  }

  async threadStart(params: AppServerThreadStartParams): Promise<AppServerThreadStartResponse> {
    const nowMs = Date.now();
    const nowSeconds = Math.floor(nowMs / 1000);
    const id = `mock-thread-${nowMs}-${this.nextThreadSequence++}`;
    const project = params.projectId
      ? projectItem(this.projects.read(params.projectId))
      : undefined;
    if (project) {
      params = {
        ...params,
        cwd: project.path,
        environments: [
          {
            environmentId: project.environmentId ?? 'local',
            cwd: project.path,
            runtimeWorkspaceRoots: project.roots,
          },
        ],
      };
    }
    const cwd = params.cwd ?? '/mock/workspace';
    const model = params.model ?? this.models.selectedModel;
    const modelProvider = params.modelProvider ?? this.models.selectedModelProvider;
    const serviceTier =
      params.serviceTier === undefined ? this.models.selectedServiceTier : params.serviceTier;
    const mode = params.permissions === ':danger-full-access' ? 'fullAccess' : DEFAULT_NEW_CONVERSATION_PERMISSION;
    this.models.threadModelContexts.set(id, {
      model,
      modelProvider,
      reasoningEffort: this.models.selectedReasoningEffort,
      serviceTier,
      collaborationMode: {
        mode: 'default',
        settings: {
          model,
          reasoning_effort: this.models.selectedReasoningEffort,
          developer_instructions: null,
        },
      },
    });

    this.state = {
      ...this.state,
      view: { ...this.state.view, activeSessionId: id },
      sessions: {
        ...this.state.sessions,
        [id]: createMockSession(
          id,
          'New Chat',
          new Date(nowMs).toISOString(),
          [],
          cwd,
          { type: 'root' },
          { type: 'none' },
        ),
      },
    };
    this.state.sessions[id].sessionItem.projectId = params.projectId;
    this.state.sessions[id].permissionMode = mode;
    if (params.environments != null) {
      this.state.sessions[id].sessionItem.primaryEnvironmentId =
        params.environments[0]?.environmentId ?? null;
    }
    this.notifyListeners(this.state);

    return {
      thread: {
        id,
        environments:
          params.environments?.map(({ environmentId, cwd, runtimeWorkspaceRoots }) => ({
            environmentId,
            cwd,
            runtimeWorkspaceRoots: runtimeWorkspaceRoots ?? [cwd],
          })) ?? null,
        model,
        reasoningEffort: this.models.selectedReasoningEffort,
        originator: 'mock',
        daybreakEnabled: null,
        daybreakProgramPropagationEnrolled: null,
        extra: null,
        sessionId: id,
        forkedFromId: null,
        attachedToThreadId: null,
        parentThreadId: null,
        preview: '',
        ephemeral: params.ephemeral ?? false,
        section: null,
        sectionEnteredAt: null,
        projectId: params.projectId ?? null,
        historyMode: params.historyMode ?? 'paginated',
        modelProvider,
        createdAt: nowSeconds,
        updatedAt: nowSeconds,
        recencyAt: nowSeconds,
        status: { type: 'idle' },
        path: `/mock/${id}.jsonl`,
        cwd,
        cliVersion: 'mock',
        source: 'appServer',
        canAcceptDirectInput: true,
        threadSource: params.threadSource ?? null,
        agentNickname: null,
        agentRole: null,
        gitInfo: null,
        name: null,
        turns: [],
      },
      model,
      modelProvider,
      serviceTier,
      disabledPluginIds: [],
      cwd,
      runtimeWorkspaceRoots: params.runtimeWorkspaceRoots ?? [cwd],
      instructionSources: [],
      ...mockPermissionSnapshot(mode),
      reasoningEffort: this.models.selectedReasoningEffort,
      multiAgentMode: 'explicitRequestOnly',
    };
  }

  private threadSettingsUpdate(params: Record<string, unknown> | undefined) {
    const threadId = mockStringParam(params, 'threadId');
    const session = this.state.sessions[threadId];
    const context = this.models.threadModelContexts.get(threadId);
    if (!session || !context) throw new Error('Mock 会话不存在');
    let mode: ConversationPermissionMode;
    if (
      params?.permissions === ':workspace' &&
      params.approvalPolicy === 'on-request' &&
      params.approvalsReviewer === 'user'
    ) {
      mode = 'requestApproval';
    } else if (
      params?.permissions === ':danger-full-access' &&
      params.approvalPolicy === 'never' &&
      params.approvalsReviewer === 'user'
    ) {
      mode = 'fullAccess';
    } else {
      throw new Error('Mock 会话权限组合无效');
    }
    this.state = {
      ...this.state,
      sessions: { ...this.state.sessions, [threadId]: { ...session, permissionMode: mode } },
    };
    const { sandbox, ...permission } = mockPermissionSnapshot(mode);
    const threadSettings: ThreadSettings = {
      ...permission,
      sandboxPolicy: sandbox,
      cwd: session.sessionItem.cwd ?? '/mock/workspace',
      disabledPluginIds: [],
      environments: this.mockThread(session).environments,
      model: context.model,
      modelProvider: context.modelProvider,
      serviceTier: context.serviceTier,
      effort: context.reasoningEffort,
      summary: null,
      collaborationMode: context.collaborationMode,
      multiAgentMode: 'explicitRequestOnly',
      personality: null,
    };
    this.notifyV2Listeners('thread/settings/updated', { threadId, threadSettings });
    return {};
  }

  async threadArchive(id: string) {
    const archived = this.state.sessions[id];
    if (!archived) return;
    const { [id]: _archived, ...sessions } = this.state.sessions;
    this.archivedSessions = { ...this.archivedSessions, [id]: archived };
    this.state = {
      ...this.state,
      sessions,
      view: {
        ...this.state.view,
        activeSessionId:
          this.state.view.activeSessionId === id ? null : this.state.view.activeSessionId,
      },
    };
    this.notifyListeners(this.state);
  }

  async threadUnarchive(id: string) {
    const restored = this.archivedSessions[id];
    if (!restored) return;
    const { [id]: _restored, ...archivedSessions } = this.archivedSessions;
    this.archivedSessions = archivedSessions;
    this.state = {
      ...this.state,
      sessions: { ...this.state.sessions, [id]: restored },
    };
    this.notifyListeners(this.state);
  }

  async threadDelete(id: string) {
    if (this.delayNextSessionAction) await this.waitForSessionActionPreview();
    this.models.threadModelContexts.delete(id);
    const { [id]: _active, ...sessions } = this.state.sessions;
    const { [id]: _archived, ...archivedSessions } = this.archivedSessions;
    this.archivedSessions = archivedSessions;
    this.state = {
      ...this.state,
      sessions,
      view: {
        ...this.state.view,
        activeSessionId:
          this.state.view.activeSessionId === id ? null : this.state.view.activeSessionId,
      },
    };
    this.notifyListeners(this.state);
  }

  private async waitForSessionActionPreview() {
    this.delayNextSessionAction = false;
    await new Promise((resolve) => setTimeout(resolve, 2200));
  }

  mockThread(session: SessionStatePayload): AppServerThread {
    const sectionId = this.threadSectionIds.get(session.sessionItem.threadId);
    return mockProtocolThread(
      session,
      this.models.threadModelContexts.get(session.sessionItem.threadId),
      this.sections.find((section) => section.id === sectionId) ?? null,
    );
  }

  private threadSectionMove({ threadId, sectionId }: ThreadSectionMoveParams) {
    const session = this.state.sessions[threadId];
    if (!session) throw new Error(`Mock thread not found: ${threadId}`);
    const section = sectionId === null ? null : this.sections.find((item) => item.id === sectionId);
    if (section === undefined) throw new Error(`Mock thread section not found: ${sectionId}`);
    if (section === null) this.threadSectionIds.delete(threadId);
    else this.threadSectionIds.set(threadId, section.id);
    this.state = {
      ...this.state,
      sessions: {
        ...this.state.sessions,
        [threadId]: { ...session, sessionItem: { ...session.sessionItem, pinned: isPinnedSection(section) } },
      },
    };
    this.notifyListeners(this.state);
    this.notifyV2Listeners('thread/section/changed', { threadId, sectionId });
    return {};
  }

  async threadSetName(id: string, name: string) {
    const session = this.state.sessions[id];
    if (!session) return;
    this.state = {
      ...this.state,
      sessions: {
        ...this.state.sessions,
        [id]: {
          ...session,
          sessionItem: { ...session.sessionItem, title: name },
        },
      },
    };
    this.notifyListeners(this.state);
  }

  async threadFork(params: AppServerThreadForkParams): Promise<AppServerThreadForkResponse> {
    if (this.delayNextSessionAction) await this.waitForSessionActionPreview();
    const original = this.state.sessions[params.threadId];
    if (!original) throw new Error(`Mock 会话不存在: ${params.threadId}`);
    const source = this.models.threadModelContexts.get(params.threadId);
    if (!source) throw new Error(`Mock 会话缺少模型快照: ${params.threadId}`);
    const now = Date.now();
    const id = `fork-${now}-${this.nextThreadSequence++}`;
    const context = structuredClone(source);
    context.model = params.model ?? context.model;
    context.modelProvider = params.modelProvider ?? context.modelProvider;
    context.collaborationMode.settings.model = context.model;
    if (params.serviceTier !== undefined) context.serviceTier = params.serviceTier;
    const fork: SessionStatePayload = {
      ...original,
      sessionItem: {
        ...original.sessionItem,
        threadId: id,
        title: `${original.sessionItem.title} (Fork)`,
        lastModified: new Date(now).toISOString(),
        recency: { at: Math.floor(now / 1000), source: 'server' },
      },
      agentTurnRunning: false,
      currentTurnId: null,
      currentTurnStartedAtMs: null,
      activeBackgroundTasks: [],
      pendingInteractions: [],
    };
    this.models.threadModelContexts.set(id, context);
    this.state = {
      ...this.state,
      view: { ...this.state.view, activeSessionId: id },
      sessions: {
        ...this.state.sessions,
        [id]: fork,
      },
    };
    this.notifyListeners(this.state);
    const thread = this.mockThread(fork);
    return {
      thread: {
        ...thread,
        modelProvider: context.modelProvider,
        forkedFromId: params.threadId,
        turns: params.excludeTurns ? [] : fork.turns,
      },
      model: context.model,
      modelProvider: context.modelProvider,
      reasoningEffort: context.reasoningEffort,
      serviceTier: context.serviceTier,
      disabledPluginIds: [],
      cwd: thread.cwd,
      runtimeWorkspaceRoots: params.runtimeWorkspaceRoots ?? [thread.cwd],
      instructionSources: [],
      ...mockPermissionSnapshot(fork.permissionMode === 'fullAccess' ? 'fullAccess' : 'requestApproval'),
      multiAgentMode: 'explicitRequestOnly',
    };
  }

  threadCompactStart(threadId: string) {
    return this.history.threadCompactStart(threadId);
  }

  threadTurnsList(params?: Record<string, unknown>) {
    return this.history.threadTurnsList(params);
  }

  threadRevert(threadId: string, beforeTurnId: string) {
    return this.history.threadRevert(threadId, beforeTurnId);
  }

  async listLoadedSessions(): Promise<string[]> {
    return Object.keys(this.state.sessions);
  }

  startThreadSearch(
    params: ThreadSearchParams,
    onPartial: ThreadSearchPartial,
  ): ThreadSearchRequest {
    return this.history.startThreadSearch(params, onPartial);
  }

  private readonly history: MockThreadHistory;

  constructor(
    private readonly getState: () => MockUiState,
    private readonly replaceState: (state: MockUiState) => void,
    private readonly notifyListeners: (state: MockUiState) => void,
    private readonly updateSession: (
      patch: Partial<SessionStatePayload>,
      threadId?: string | null,
    ) => void,
    private readonly notifyV2Listeners: MockNotify,
    private readonly models: MockModels,
  ) {
    this.history = new MockThreadHistory(
      getState,
      replaceState,
      notifyListeners,
      notifyV2Listeners,
      (session) => this.mockThread(session),
    );
  }

  private get state() {
    return this.getState();
  }

  private set state(state: MockUiState) {
    this.replaceState(state);
  }

  readonly backgroundTerminals = new MockBackgroundTerminals(
    () => this.getState(),
    (patch, threadId) => this.updateSession(patch, threadId),
  );

  readonly rpc = mockRpcRoutes([
    ...this.backgroundTerminals.rpc,
    [
      { prefix: 'project/' },
      (params, method) => {
        const result = this.projects.handle(method, params ?? {});
        if (method === 'project/delete') {
          const id = mockStringParam(params, 'projectId');
          for (const session of [
            ...Object.values(this.state.sessions),
            ...Object.values(this.archivedSessions),
          ]) {
            if (session.sessionItem.projectId === id) session.sessionItem.projectId = null;
          }
          this.notifyListeners(this.state);
        }
        return result;
      },
    ],
    [
      'thread/start',
      async (params) => {
        return await this.threadStart(params as AppServerThreadStartParams);
      },
    ],
    [
      'thread/settings/update',
      (params) => {
        return this.threadSettingsUpdate(params);
      },
    ],
    [
      'thread/loaded/list',
      () => {
        return { data: Object.keys(this.state.sessions), nextCursor: null };
      },
    ],
    [
      'thread/read',
      (params) => {
        const threadId = mockStringParam(params, 'threadId');
        const session = this.state.sessions[threadId];
        if (!session) throw new Error(`Mock thread not found: ${threadId}`);
        return { thread: this.mockThread(session) };
      },
    ],
    [
      'thread/list',
      (params) => {
        if (
          !this.completedDemoScheduled &&
          this.state.sessions['mock-completed-thread-id']?.agentTurnRunning
        ) {
          this.completedDemoScheduled = true;
          setTimeout(() => {
            if (this.state.sessions['mock-completed-thread-id']?.agentTurnRunning) {
              this.updateSession({ agentTurnRunning: false }, 'mock-completed-thread-id');
            }
          }, 150);
        }
        const query = params as AppServerThreadListParams;
        const demo = query.archived ? this.archiveFailureDemo : null;
        if (demo?.stage === 'armed' && (query.cursor == null) === (demo.page === 'initial')) {
          this.archiveFailureDemo = { ...demo, stage: 'retry' };
          throw new Error('模拟已归档会话读取失败');
        }
        return listMockThreads(
          demo ? { ...query, limit: 2 } : query,
          query.archived ? this.archivedSessions : this.state.sessions,
          (session) => this.mockThread(session),
        );
      },
    ],
    [
      'i-mock/archive/prepare-failure',
      (params) => {
        const page = mockStringParam(params, 'page');
        if (page !== 'initial' && page !== 'pagination') throw new Error('未知的归档失败场景');
        this.prepareArchiveFailureDemo(page);
        return {};
      },
    ],
    ['threadSection/list', () => ({ data: this.sections, nextCursor: null })],
    [
      'threadSection/create',
      (params) => {
        const { name, appearance } = params as ThreadSectionCreateParams;
        const section = { id: `mock-section-${this.sections.length + 1}`, name, appearance: appearance ?? null };
        this.sections = [...this.sections, section];
        return { section };
      },
    ],
    ['thread/section/move', (params) => this.threadSectionMove(params as ThreadSectionMoveParams)],
    ['i-mock/sessionAction/delayNext', () => { this.delayNextSessionAction = true; }],
    [
      'thread/archive',
      async (params) => {
        await this.threadArchive(mockStringParam(params, 'threadId'));
        return {};
      },
    ],
    [
      'thread/fork',
      (params) => this.threadFork({
        ...params,
        threadId: mockStringParam(params, 'threadId'),
      }),
    ],
    [
      'thread/unarchive',
      async (params) => {
        const threadId = mockStringParam(params, 'threadId');
        const restored = this.archivedSessions[threadId];
        if (!restored) throw new Error(`Mock archived thread not found: ${threadId}`);
        await this.threadUnarchive(threadId);
        return { thread: this.mockThread(restored) };
      },
    ],
    [
      'thread/delete',
      async (params) => {
        await this.threadDelete(mockStringParam(params, 'threadId'));
        return {};
      },
    ],
    [
      'thread/revert',
      async (params) => {
        return await this.threadRevert(
          mockStringParam(params, 'threadId'),
          mockStringParam(params, 'beforeTurnId'),
        );
      },
    ],
    [
      'i-mock/history/create-initial-failure',
      () => this.createInitialHistoryFailureDemo(),
    ],
    [
      'thread/turns/list',
      async (params) => {
        return await this.threadTurnsList(params);
      },
    ],
  ]);
}

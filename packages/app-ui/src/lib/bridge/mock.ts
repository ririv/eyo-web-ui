import type { ThreadSearchPartial, ThreadSearchRequest } from '../appServer/runtime/thread-search';
import { BackendReplyLostError } from '../appServer/runtime/pending';
import type { ThreadSearchParams } from '@ririv/codex-api/generated/v2/ThreadSearchParams';
import { SITE_ICON_METHOD } from '../appServer/api/siteIcon';
import { WEB_SEARCH_CALL_METHOD } from '../appServer/api/webSearchCall';
import { mockWebSearchCall } from './mock/fixtures/webSearchCall';
import { HOST_EXECUTION_APPROVAL_METHOD } from '../executionProviders/sshExecutionApproval';
import { SSH_CONNECT_METHOD } from '../appServer/api/execution-providers';
import { type ApprovalKind as ApprovalKindType, type ChatRenderItem } from '@ririv/agent-ui';
import { type SessionStatePayload } from '../types';
import type { MockUiState } from '$lib/bridge/mock/state';
import type { NativeBridge } from './types';
import { MOCK_PROJECT_ID } from './mock/threads/projects';
import type {
  AppServerFuzzyFileSearchParams,
  AppServerFuzzyFileSearchResponse,
  AppServerSkillsListResponse,
  AppServerListMcpServerStatusParams,
  AppServerThreadStartParams,
  AppServerThreadStartResponse,
  AppServerThreadTurnsListResponse,
  AppServerThreadForkParams,
  AppServerTurnStartParams,
  AppServerTurnStartResponse,
} from '@ririv/codex-api';
import { MockAction, type MockAction as MockActionType } from './mock/actions';
import {
  appendBulkMockSessions,
  createInitialMockState,
  MOCK_PRIMARY_THREAD_ID,
  mockPatchFromRenderItems,
  mockRenderItems,
  readBulkSessionCount,
} from './mock/fixtures';
import { runFullFlowScenario } from './mock/scenarios';
import { runMockBridgeAction } from './mock/scenarios/debugActions';
import { MockRpcRouter, mockRpcRoutes, mockStringParam } from './mock/rpc';
import { MockWorkspace } from './mock/workspace/workspace';
import { MockModels } from './mock/settings/models';
import { MockFiles } from './mock/files/files';
import { MockQueue } from './mock/threads/queue';
import { MockComposerFailures, readMockComposerFailure } from './mock/threads/composerFeedback';
import { m } from '$lib/paraglide/messages';
import { MockPlatform } from './mock/platform/platform';
import { mockDictionaryRoutes } from './mock/platform/dictionary';
import { MockMcp } from './mock/settings/mcp';
import { MockThreads } from './mock/threads/threads';
import { MockInteractionResponses } from './mock/interactions/interactionResponses';
import { MockReplyDemo } from './mock/turns/replyDemo';
import { MockTurns } from './mock/turns/turns';
import { MockSkills } from './mock/settings/skills';
import { mockWorkspaceDemoPlugin } from './mock/fixtures/workspaceDemoPlugin';
import { MOCK_MINIMAX_REASONING } from './mock/fixtures/modelList';
import { createMockLongBackgroundTerminal } from './mock/backgroundTerminals/backgroundTerminalActivity';
import { mockAppUiToolRoutes } from './mock/app-ui-tools';

export { MockAction };

export type { MockActionType };

import type { MockAccountScenario } from './mock/settings/models';
export type { MockAccountScenario } from './mock/settings/models';

import type { MockPluginScenarioArgs } from './mock/settings/mcp';
export type { MockPluginScenario } from './mock/settings/mcp';

export { isMockReplyDemoTurn } from './mock/turns/replyDemo';
const quietMockMethods = new Set<string>([
  SITE_ICON_METHOD,
  WEB_SEARCH_CALL_METHOD,
  'account/login/start',
  'ext/modelConnection/save',
  'ext/modelConnection/remove',
  HOST_EXECUTION_APPROVAL_METHOD,
  SSH_CONNECT_METHOD,
]);

export class MockBridgeImpl implements NativeBridge {
  private readonly workspace = new MockWorkspace((method, params) =>
    this.notifyV2Listeners(method, params),
  );
  private readonly mcp = new MockMcp((method, params) => this.notifyV2Listeners(method, params));
  private readonly models = new MockModels(
    this.mcp,
    () => this.getState(),
    (method, params) => this.notifyV2Listeners(method, params),
    (patch) => this.updateSession(patch),
  );
  private readonly files = new MockFiles(() => this.platform.filesAccessGranted());
  private readonly queue = new MockQueue();
  private readonly composerFailures = new MockComposerFailures();
  private readonly platform = new MockPlatform(
    () => this.state.sessions,
    (patch, id) => this.updateSession(patch, id),
    (method, params) => this.notifyV2Listeners(method, params),
    (session) => this.threads.mockThread(session).cwd,
  );
  private readonly threads = new MockThreads(
    () => this.getState(),
    (state) => {
      this.state = state;
    },
    (state) => this.notifyListeners(state),
    (patch, id) => this.updateSession(patch, id),
    (method, params) => this.notifyV2Listeners(method, params),
    this.models,
  );
  private readonly interactionResponses = new MockInteractionResponses(
    () => this.state.sessions,
    (patch, id) => this.updateSession(patch, id),
  );
  private readonly replyDemo = new MockReplyDemo(
    () => this.getState(),
    (state) => {
      this.state = state;
    },
    (method, params) => this.notifyV2Listeners(method, params),
  );
  private readonly skills = new MockSkills(
    () => this.mcp.installedAgentPlugins.get(mockWorkspaceDemoPlugin.id)?.enabled === true,
  );
  private readonly turns = new MockTurns({
    getState: () => this.getState(),
    replaceState: (state) => {
      this.state = state;
    },
    notifyState: (state) => this.notifyListeners(state),
    notify: (method, params) => this.notifyV2Listeners(method, params),
    updateSession: (patch, id) => this.updateSession(patch, id),
    debugTrigger: (action) => this.debugTrigger(action),
    interruptReply: (threadId, turnId) => this.replyDemo.interruptMockReplyDemo(threadId, turnId),
    hasPendingModel: (threadId) => Boolean(this.models.threadModelContexts.get(threadId)?.next),
    applyCollaborationMode: (threadId, mode) => this.models.applyTurnCollaborationMode(threadId, mode),
    runFullFlow: (threadId, turnId) => runFullFlowScenario(this, threadId, turnId),
  });

  setAccountScenario(scenario: MockAccountScenario) {
    this.models.setAccountScenario(scenario);
  }

  toggleAccountScenario() {
    this.models.toggleAccountScenario();
  }

  setModelLoadingDelay(delayed: boolean) {
    this.models.setModelLoadingDelay(delayed);
  }

  modelList(providerId?: string) {
    return this.models.modelList(providerId);
  }

  loadUserEnv() {
    return this.models.loadUserEnv();
  }

  supportsSystemDirectoryPicker() {
    return this.requestSystemDirectory !== null;
  }

  async pickDirectory() {
    if (!this.requestSystemDirectory) throw new Error('Mock 系统目录选择器未接入');
    this.files.beginDirectoryPick();
    const path = await this.requestSystemDirectory();
    this.files.finishDirectoryPick(path);
    return path;
  }

  accountRead() {
    return this.models.accountRead();
  }

  accountRateLimitsRead() {
    return this.models.accountRateLimitsRead();
  }

  accountLoginStart(params: unknown) {
    return this.models.accountLoginStart(params);
  }

  accountLoginCancel(loginId: string) {
    return this.models.accountLoginCancel(loginId);
  }

  accountLogout() {
    return this.models.accountLogout();
  }

  fuzzyFileSearch(
    params: AppServerFuzzyFileSearchParams,
  ): Promise<AppServerFuzzyFileSearchResponse> {
    return this.files.fuzzyFileSearch(params);
  }

  mcpServerStatusList(params?: AppServerListMcpServerStatusParams) {
    return this.mcp.mcpServerStatusList(params);
  }

  mcpServerReload() {
    return this.mcp.mcpServerReload();
  }

  loadSession(_threadId: string): Promise<undefined> {
    return this.threads.loadSession(_threadId);
  }

  createNewSession(path?: string) {
    return this.threads.createNewSession(path);
  }

  threadStart(params: AppServerThreadStartParams): Promise<AppServerThreadStartResponse> {
    return this.threads.threadStart(params);
  }

  threadArchive(id: string) {
    return this.threads.threadArchive(id);
  }

  threadUnarchive(id: string) {
    return this.threads.threadUnarchive(id);
  }

  threadDelete(id: string) {
    return this.threads.threadDelete(id);
  }

  threadSetName(id: string, name: string) {
    return this.threads.threadSetName(id, name);
  }

  threadFork(params: AppServerThreadForkParams) {
    return this.threads.threadFork(params);
  }

  threadCompactStart(threadId: string) {
    return this.threads.threadCompactStart(threadId);
  }

  threadTurnsList(params?: Record<string, unknown>): Promise<AppServerThreadTurnsListResponse> {
    return this.threads.threadTurnsList(params);
  }

  threadRevert(threadId: string, beforeTurnId: string) {
    return this.threads.threadRevert(threadId, beforeTurnId);
  }

  listLoadedSessions(): Promise<string[]> {
    return this.threads.listLoadedSessions();
  }

  startThreadSearch(
    params: ThreadSearchParams,
    onPartial: ThreadSearchPartial,
  ): ThreadSearchRequest {
    return this.threads.startThreadSearch(params, onPartial);
  }

  threadBackgroundTerminalsClean(threadId: string) {
    return this.threads.backgroundTerminals.threadBackgroundTerminalsClean(threadId);
  }

  threadBackgroundTerminalsList(threadId: string) {
    return this.threads.backgroundTerminals.threadBackgroundTerminalsList(threadId);
  }

  threadBackgroundTerminalsTerminate(threadId: string, processId: string) {
    return this.threads.backgroundTerminals.threadBackgroundTerminalsTerminate(threadId, processId);
  }

  skillsList(): Promise<AppServerSkillsListResponse> {
    return this.skills.skillsList();
  }

  resolveElicitation(
    threadId: string,
    requestId: string,
    decision: 'accept' | 'decline' | 'cancel',
  ) {
    return this.interactionResponses.resolveElicitation(threadId, requestId, decision);
  }

  respondUserInput(
    threadId: string,
    id: string,
    responseJson: string,
    resolution: 'answered' | 'cancelled',
  ) {
    return this.interactionResponses.respondUserInput(
      threadId,
      id,
      responseJson,
      resolution,
    );
  }

  approveCommand(
    threadId: string,
    id: string,
    kind: ApprovalKindType,
    actionId?: string,
  ) {
    return this.interactionResponses.approveCommand(threadId, id, kind, actionId);
  }

  denyCommand(threadId: string, id: string, kind: ApprovalKindType) {
    return this.interactionResponses.denyCommand(threadId, id, kind);
  }

  private readonly rpc = new MockRpcRouter([
    this.workspace.rpc,
    this.models.rpc,
    this.files.rpc,
    this.queue.rpc,
    this.platform.rpc,
    mockDictionaryRoutes(() => this.pickDirectory()),
    this.mcp.rpc,
    this.mcp.pluginMarketplace.rpc,
    this.threads.rpc,
    this.turns.rpc,
    this.skills.rpc,
    mockAppUiToolRoutes(),
    mockRpcRoutes([
      ['i-platform/pickDirectory', async () => ({ path: await this.pickDirectory() })],
      [WEB_SEARCH_CALL_METHOD, (params) => mockWebSearchCall(mockStringParam(params, 'callId'))],
      [
        'i-mock/composer/prepare-failure',
        async (params) => {
          const failure = readMockComposerFailure(params?.failure);
          const threadId = this.threads.createComposerFailureDemo(failure);
          if (failure === 'edit-queue') {
            await this.callV2('thread/queue/add', {
              threadId,
              clientUserMessageId: `${threadId}-queued`,
              input: [{ type: 'text', text: m.mock_chat_history_demo_prompt(), text_elements: [] }],
            });
          }
          this.composerFailures.arm(threadId, failure);
          return { threadId };
        },
      ],
      [
        'ext/pluginPackage/review',
        () => {
          const { manifest, fingerprint, features, mcp } = mockWorkspaceDemoPlugin;
          return {
            manifest, fingerprint, features, mcp,
          };
        },
      ],
      [
        'ext/pluginPackage/install',
        (params) => {
          if (mockStringParam(params, 'fingerprint') !== mockWorkspaceDemoPlugin.fingerprint) {
            throw new Error('Mock 插件内容已变化');
          }
          const pluginId = mockWorkspaceDemoPlugin.id;
          this.mcp.installedAgentPlugins.set(pluginId, { enabled: true });
          return { pluginId, installation: {} };
        },
      ],
      [
        'ext/pluginPackage/inspect',
        async (params) => {
          const id = mockStringParam(params, 'pluginId');
          if (!this.mcp.installedAgentPlugins.has(id)) throw new Error('Mock 插件未安装');
          const { manifest, features, contents, background: backgroundUrl } = mockWorkspaceDemoPlugin;
          if (!params?.includeAsset) return { manifest, features, contents, background: null };
          const response = await fetch(backgroundUrl);
          if (!response.ok) throw new Error('无法读取 Mock 插件背景');
          const bytes = new Uint8Array(await response.arrayBuffer());
          return {
            manifest,
            features,
            contents,
            background: {
              mimeType: 'image/jpeg',
              base64: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')),
            },
          };
        },
      ],
      [
        'plugin/uninstall',
        (params) => {
          if (!this.mcp.installedAgentPlugins.delete(mockStringParam(params, 'pluginId'))) {
            throw new Error('Mock 插件未安装');
          }
          return {};
        },
      ],
      [
        'i-platform/openAuthorizationUrl',
        () => {
          return {};
        },
      ],
    ]),
  ]);

  private mockState: MockUiState = appendBulkMockSessions(
    createInitialMockState(),
    readBulkSessionCount(globalThis.location?.search ?? ''),
  );
  private notifyListeners: (state: MockUiState) => void;
  private notifyV2Listeners: (method: string, params: Record<string, unknown>) => void;

  private get state(): MockUiState {
    if (!this.readSelection) return this.mockState;
    const activeSessionId = this.readSelection();
    if (this.mockState.view.activeSessionId === activeSessionId) return this.mockState;
    return { ...this.mockState, view: { activeSessionId } };
  }

  private set state(value: MockUiState) {
    this.mockState = value;
  }

  constructor(
    notifyFn: (state: MockUiState) => void,
    notifyV2Fn: (method: string, params: Record<string, unknown>) => void = () => {},
    fixture?: 'workspace-demo',
    private readonly readSelection?: () => string | null,
    private readonly requestSystemDirectory: (() => Promise<string | null>) | null = null,
  ) {
    this.notifyListeners = notifyFn;
    this.notifyV2Listeners = notifyV2Fn;
    if (fixture === 'workspace-demo') {
      this.mcp.installedAgentPlugins.set(mockWorkspaceDemoPlugin.id, { enabled: true });
      this.mockState.sessions[MOCK_PRIMARY_THREAD_ID].activeBackgroundTasks = [
        createMockLongBackgroundTerminal('initial'),
      ];
    }
    for (const [threadId, { sessionItem }] of Object.entries(this.state.sessions)) {
      const sampling = threadId === MOCK_MINIMAX_REASONING.threadId
        ? { reasoningEffort: null, serviceTier: null }
        : undefined;
      this.models.threadModelContexts.set(
        threadId,
        this.models.defaultModelContext(sessionItem.modelIdentity, sampling),
      );
    }
    for (const threadId of [
      'mock-thread-id',
      'mock-running-thread-id',
      'mock-pending-thread-id',
      'mock-completed-thread-id',
    ]) {
      const item = this.state.sessions[threadId]?.sessionItem;
      if (item) item.projectId = MOCK_PROJECT_ID;
    }
    this.notifyListeners(this.state);
  }

  getState() {
    return this.state;
  }

  update(patch: Partial<MockUiState>) {
    this.state = { ...this.state, ...patch };
    this.notifyListeners(this.state);
  }

  updateSession(patch: Partial<SessionStatePayload>, activeId = this.state.view.activeSessionId) {
    if (!activeId) return;
    const current = this.state.sessions[activeId];
    if (!current) return;
    this.state = {
      ...this.state,
      sessions: {
        ...this.state.sessions,
        [activeId]: { ...current, ...patch },
      },
    };
    this.notifyListeners(this.state);
    if (current.agentTurnRunning && patch.agentTurnRunning === false) {
      const change = this.models.threadModelContexts.get(activeId)?.next;
      if (change?.type === 'pending') {
        this.models.applyModelSelection(change.selection);
        this.notifyV2Listeners('ext/thread/modelSelection/changed', { threadId: activeId });
      }
    }
  }

  setPluginScenario(...[target, scenario]: MockPluginScenarioArgs) {
    if (target === 'skills' || target === 'all') {
      this.skills.skillsScenario = scenario;
    }
    if (target === 'mcp' || target === 'all') {
      this.mcp.setScenario(scenario);
    }
    if (target === 'market' || target === 'all') {
      this.mcp.pluginMarketplace.setScenario(scenario);
    }
  }

  updateRenderItem(itemId: string, updater: (item: ChatRenderItem) => ChatRenderItem) {
    const activeId = this.state.view.activeSessionId;
    if (!activeId) return;
    const session = this.state.sessions[activeId];
    if (!session) return;
    const nextItems = mockRenderItems(session);
    const idx = nextItems.findIndex((it) => it.data.id === itemId);
    if (idx >= 0) {
      nextItems[idx] = updater(structuredClone(nextItems[idx]));
      this.updateSession(mockPatchFromRenderItems(nextItems));
    }
  }

  sendMessage(threadId: string, text: string) {
    return this.turns.sendMessage(threadId, text);
  }

  turnInterrupt(threadId: string, turnId: string) {
    return this.turns.turnInterrupt(threadId, turnId);
  }

  turnStart(params: AppServerTurnStartParams): Promise<AppServerTurnStartResponse> {
    return this.turns.turnStart(params);
  }

  configRead(params: unknown) {
    return this.models.configRead(params);
  }

  configValueWrite(params: unknown) {
    return this.models.configValueWrite(params);
  }

  configBatchWrite(params: unknown) {
    return this.models.configBatchWrite(params);
  }

  async appsList() {
    return [];
  }
  async configRequirementsRead() {
    return [];
  }
  async collaborationModeList() {
    return [];
  }
  async experimentalFeatureList() {
    return [];
  }
  async mockExperimentalMethod(params: unknown) {
    return { pong: true };
  }
  async commandExec(params: unknown) {
    return { processId: 'mock-proc' };
  }
  async feedbackUpload(params: unknown) {
    return { success: true };
  }
  async callV2<TResponse = unknown>(
    method: string,
    params?: Record<string, unknown>,
  ): Promise<TResponse> {
    // 含凭据的调用不写入调试日志。
    if (!quietMockMethods.has(method)) {
      console.log('[MockBridge] callV2: ' + method, params);
    }
    this.composerFailures.beforeRpc(method, params);
    const sendReply = this.composerFailures.takeSendReplyScenario(method, params);
    if (sendReply === 'lost-send-not-found') throw new BackendReplyLostError();
    if (sendReply === 'late-start-reply') {
      return await this.turns.turnStart(params as AppServerTurnStartParams, { completeBeforeReply: true }) as TResponse;
    }
    const handler = this.rpc.find(method);
    const response = handler ? await handler(params, method) : {};
    if (sendReply === 'lost-send-reply') throw new BackendReplyLostError();
    return response as TResponse;
  }

  debugTrigger(action: MockActionType, payload?: unknown) {
    runMockBridgeAction(
      this,
      {
        notify: (method, params) => this.notifyV2Listeners(method, params),
        replyDemo: this.replyDemo,
        turns: this.turns,
        interactions: this.interactionResponses,
      },
      action,
      payload,
    );
  }
}

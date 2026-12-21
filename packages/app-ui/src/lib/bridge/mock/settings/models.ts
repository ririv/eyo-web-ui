import { BridgeRpcError } from '../../../appServer/runtime/rpc-error';
import type { ConversationModelIdentity, SessionStatePayload } from '../../../types';
import type { MockUiState } from '$lib/bridge/mock/state';
import type {
  ModelConnectionForm,
  ModelConnectionRemoveResult,
  ModelConnectionSaveResult,
} from '../../../appServer/api/config';
import { mockRemovedModelEnv, mockSavedModelEnv } from './modelConnection';
import { readModelInventory } from '../../../settings/modelInventory';
import type { ThreadModelSelection, ThreadModelContext } from '../../../appServer/api/thread';
import type { AppServerCollaborationMode, AppServerReasoningEffort } from '@ririv/codex-api';
import { MOCK_MINIMAX_REASONING, mockModelList, mockOpenCodeGoCatalog } from '../fixtures/modelList';
import { modelDescriptorFromProtocol } from '@ririv/codex-api-adapter';
import { mockRpcRoutes, mockStringParam } from '../rpc';
import type { MockMcp } from './mcp';
import { MOCK_CODEX_HOME } from '../files/files';

export type MockAccountScenario = 'needsLogin' | 'signedIn' | 'noAuthRequired' | 'apiKey';

export class MockModels {
  private accountScenario: MockAccountScenario = 'signedIn';
  private pendingLoginId: string | null = null;

  selectedModel = 'gpt-5.2';

  selectedModelProvider = 'openai';

  selectedReasoningEffort: AppServerReasoningEffort | null = 'medium';

  selectedServiceTier: string | null = 'default';

  threadModelContexts = new Map<string, ThreadModelContext>();

  private userEnv: Record<string, string> = {
    OPENAI_MODEL_NAME: 'gpt-5.2',
    DEEPSEEK_API_KEY: 'mock-deepseek-key',
    DEEPSEEK_MODEL_NAME: 'deepseek-flash',
    DEEPSEEK_BASE_URL: 'https://api.deepseek.com',
    DEEPSEEK_WIRE_API: 'responses',
    OPENCODE_GO_API_KEY: 'mock-opencode-go',
    OPENCODE_GO_MODEL_NAME: MOCK_MINIMAX_REASONING.model,
    OPENCODE_GO_BASE_URL: 'https://opencode.ai/inference/go/openai/v1',
    OPENCODE_GO_WIRE_API: 'responses',
  };

  private isModelLoadingDelayed = false;
  private delayNextModelSelection = false;

  private modelConfigurationScenario: 'ready' | 'unavailable' | 'needsAttach' | 'readFailed' = 'ready';

  private providerSettingsSaveFailure: 'environment' | 'definition' | null = null;

  private modelCatalogScenario:
    | 'normal'
    | 'duplicate'
    | 'unknown'
    | 'error'
    | 'slow'
    | 'retryInitialError'
    | 'retryDelayed' = 'normal';

  private modelCatalogRetryVersion = 0;
  private compactOpenAiCatalog = false;

  private modelLoadingResolvers: Array<() => void> = [];

  defaultModelContext(
    identity: ConversationModelIdentity = {
      model: this.selectedModel,
      modelProvider: this.selectedModelProvider,
    },
    sampling: Pick<ThreadModelContext, 'reasoningEffort' | 'serviceTier'> = {
      reasoningEffort: this.selectedReasoningEffort,
      serviceTier: this.selectedServiceTier,
    },
  ): ThreadModelContext {
    return {
      ...identity,
      ...sampling,
      collaborationMode: {
        mode: 'default',
        settings: {
          model: identity.model,
          reasoning_effort: sampling.reasoningEffort,
          developer_instructions: null,
        },
      },
    };
  }

  applyTurnCollaborationMode(threadId: string, mode: AppServerCollaborationMode | null | undefined) {
    const previous = this.threadModelContexts.get(threadId);
    if (!previous) throw new Error(`Mock 会话不存在: ${threadId}`);
    if (!mode) return previous.collaborationMode.mode;
    this.threadModelContexts.set(threadId, {
      ...previous,
      collaborationMode: mode,
      model: mode.settings.model,
      reasoningEffort: mode.settings.reasoning_effort,
    });
    return mode.mode;
  }

  setAccountScenario(scenario: MockAccountScenario) {
    this.accountScenario = scenario;
    if (this.pendingLoginId) {
      this.notify('account/login/completed', {
        loginId: this.pendingLoginId,
        success: scenario === 'signedIn',
        error: null,
      });
      this.pendingLoginId = null;
    }
    this.notify('account/updated', {
      authMode: scenario === 'signedIn' ? 'chatgpt' : scenario === 'apiKey' ? 'apiKey' : null,
    });
  }

  toggleAccountScenario() {
    this.setAccountScenario(
      this.accountScenario === 'signedIn' || this.accountScenario === 'apiKey'
        ? 'needsLogin'
        : 'signedIn',
    );
  }

  setModelLoadingDelay(delayed: boolean) {
    this.isModelLoadingDelayed = delayed;
    if (!delayed) {
      this.modelLoadingResolvers.forEach((resolve) => resolve());
      this.modelLoadingResolvers = [];
    }
  }

  applyModelSelection(params: ThreadModelSelection): ThreadModelContext {
    const previous = this.threadModelContexts.get(params.threadId);
    if (!previous) throw new Error(`Mock 会话不存在: ${params.threadId}`);
    const context: ThreadModelContext = {
      ...previous,
      model: params.model,
      modelProvider: params.modelProvider,
      reasoningEffort: params.reasoningEffort,
      serviceTier: params.serviceTier,
      collaborationMode: {
        ...previous.collaborationMode,
        settings: {
          ...previous.collaborationMode.settings,
          model: params.model,
          reasoning_effort: params.reasoningEffort,
        },
      },
      next: null,
    };
    this.threadModelContexts.set(params.threadId, context);
    return context;
  }

  async accountRead() {
    if (this.accountScenario === 'needsLogin') {
      return { account: null, requiresOpenaiAuth: true };
    }
    if (this.accountScenario === 'noAuthRequired') {
      return { account: null, requiresOpenaiAuth: false };
    }
    if (this.accountScenario === 'apiKey') {
      return { account: { type: 'apiKey' }, requiresOpenaiAuth: false };
    }
    return {
      account: { type: 'chatgpt', email: 'mock@example.com', planType: 'plus' },
      requiresOpenaiAuth: true,
    };
  }

  async accountRateLimitsRead() {
    return {
      rateLimits: {
        limitId: 'codex',
        limitName: 'Codex',
        primary: {
          usedPercent: 32,
          windowDurationMins: 300,
          resetsAt: Math.floor(Date.now() / 1000) + 3600,
        },
        secondary: {
          usedPercent: 18,
          windowDurationMins: 10_080,
          resetsAt: Math.floor(Date.now() / 1000) + 86_400,
        },
        credits: {
          hasCredits: true,
          unlimited: false,
          balance: '38',
        },
        planType: 'plus',
        rateLimitReachedType: null,
      },
      rateLimitsByLimitId: null,
    };
  }

  async accountLoginStart(params: unknown) {
    const loginParams = params as { type?: string; apiKey?: string };
    if (loginParams.type === 'apiKey') {
      if (!loginParams.apiKey?.trim()) throw new Error('Mock API Key 不能为空');
      this.setAccountScenario('apiKey');
      return { type: 'apiKey' };
    }
    if (loginParams.type === 'chatgptDeviceCode') {
      const response = {
        type: 'chatgptDeviceCode',
        loginId: 'mock-device-login',
        verificationUrl: 'https://auth.openai.com/activate',
        userCode: 'MOCK-2026',
      };
      this.pendingLoginId = response.loginId;
      return response;
    }
    const response = {
      type: 'chatgpt',
      loginId: 'mock-oauth-login',
      authUrl: 'https://auth.openai.com/oauth/mock',
    };
    this.pendingLoginId = response.loginId;
    return response;
  }

  async accountLoginCancel(loginId: string) {
    if (this.pendingLoginId !== loginId) return { status: 'notFound' };
    this.pendingLoginId = null;
    return { status: 'canceled' };
  }

  async accountLogout() {
    this.setAccountScenario('needsLogin');
    return {};
  }

  async modelList(providerId = this.selectedModelProvider) {
    if (this.isModelLoadingDelayed) {
      await new Promise<void>((resolve) => this.modelLoadingResolvers.push(resolve));
    }
    return mockModelList(providerId);
  }

  async loadUserEnv() {
    const env = structuredClone(this.userEnv);
    if (
      this.modelCatalogScenario === 'retryInitialError' ||
      this.modelCatalogScenario === 'retryDelayed'
    ) {
      // 每次启动场景都模拟新连接，确保首次失败时没有旧目录可用。
      env.DEEPSEEK_API_KEY = `mock-deepseek-retry-${this.modelCatalogRetryVersion}`;
      env.DEEPSEEK_MODEL_NAME = 'deepseek-flash';
    }
    if (this.modelCatalogScenario === 'duplicate') {
      const inventory = readModelInventory(env, 'deepseek');
      const id = 'deepseek-flash';
      env.DEEPSEEK_MODEL_LIST = JSON.stringify({
        ...inventory,
        manual: [
          ...inventory.manual.filter((item) => item.id !== id),
          { id, name: 'DeepSeek Flash' },
        ],
      });
    }
    return env;
  }

  private saveModelConnection(form: ModelConnectionForm): ModelConnectionSaveResult {
    const failure = this.providerSettingsSaveFailure;
    this.providerSettingsSaveFailure = null;
    if (failure === 'environment') return { type: 'environmentFailed' };
    this.userEnv = mockSavedModelEnv(this.userEnv, form);
    if (failure === 'definition') return { type: 'definitionFailed' };
    return { type: 'saved', env: structuredClone(this.userEnv) };
  }

  async configRead(params: unknown) {
    if (this.isModelLoadingDelayed) {
      await new Promise<void>((resolve) => this.modelLoadingResolvers.push(resolve));
    }
    return {
      config: {
        model: this.selectedModel,
        model_provider: this.selectedModelProvider,
        model_reasoning_effort: this.selectedReasoningEffort,
        service_tier: this.selectedServiceTier,
        mcp_servers: this.mcp.readConfig(),
        plugins: Object.fromEntries(this.mcp.installedAgentPlugins),
        marketplaces: Object.fromEntries(this.mcp.pluginMarketplace.managed),
        profiles: {},
      },
      origins: {},
      layers: null,
    };
  }
  async configValueWrite(params: unknown) {
    const writeParams = params as { keyPath?: string; value?: unknown };
    if (writeParams.keyPath === 'model' && typeof writeParams.value === 'string') {
      this.selectedModel = writeParams.value;
    }
    if (writeParams.keyPath === 'model_provider' && typeof writeParams.value === 'string') {
      this.selectedModelProvider = writeParams.value;
    }
    if (writeParams.keyPath === 'model_reasoning_effort') {
      this.selectedReasoningEffort = writeParams.value as AppServerReasoningEffort | null;
    }
    if (writeParams.keyPath === 'service_tier') {
      this.selectedServiceTier = typeof writeParams.value === 'string' ? writeParams.value : null;
    }
    this.mcp.applyMcpConfigEdit(writeParams);
    return {
      status: 'success',
      version: 'mock',
      filePath: '/mock/config.toml',
      overriddenMetadata: null,
    };
  }
  async configBatchWrite(params: unknown) {
    const writeParams = params as { edits?: Array<{ keyPath: string; value: unknown }> };
    for (const edit of writeParams.edits ?? []) {
      if (edit.keyPath === 'model' && typeof edit.value === 'string') {
        this.selectedModel = edit.value;
      }
      if (edit.keyPath === 'model_provider' && typeof edit.value === 'string') {
        this.selectedModelProvider = edit.value;
      }
      if (edit.keyPath === 'model_reasoning_effort') {
        this.selectedReasoningEffort = edit.value as AppServerReasoningEffort | null;
      }
      if (edit.keyPath === 'service_tier') {
        this.selectedServiceTier = typeof edit.value === 'string' ? edit.value : null;
      }
      this.mcp.applyMcpConfigEdit(edit);
    }
    return {
      status: 'success',
      version: 'mock',
      filePath: '/mock/config.toml',
      overriddenMetadata: null,
    };
  }

  constructor(
    private readonly mcp: MockMcp,
    private readonly getState: () => MockUiState,
    private readonly notify: (method: string, params: Record<string, unknown>) => void,
    private readonly updateSession: (
      patch: Partial<SessionStatePayload>,
      threadId?: string | null,
    ) => void,
  ) {}

  private assertModelConfigurationReadable() {
    if (this.modelConfigurationScenario === 'readFailed') {
      throw new BridgeRpcError({ code: -32603, message: 'Failed to read model' });
    }
    // 保留真实宿主的错误类型，由选择器显示说明和重试入口。
    if (this.modelConfigurationScenario !== 'ready') {
      throw new BridgeRpcError({ code: -32600, message: 'Not initialized' });
    }
  }

  readonly rpc = mockRpcRoutes([
    [
      'config/read',
      async (params) => {
        this.assertModelConfigurationReadable();
        return await this.configRead(params);
      },
    ],
    [
      'config/value/write',
      async (params) => {
        return await this.configValueWrite(params);
      },
    ],
    [
      'config/batchWrite',
      async (params) => {
        return await this.configBatchWrite(params);
      },
    ],
    [
      'account/login/start',
      async (params) => {
        return await this.accountLoginStart(params);
      },
    ],
    [
      'ext/modelConnection/save',
      (params) => {
        return this.saveModelConnection(params as ModelConnectionForm);
      },
    ],
    [
      'ext/modelConnection/remove',
      (params) => {
        const providerId = mockStringParam(params, 'providerId');
        const result: ModelConnectionRemoveResult =
          providerId === this.selectedModelProvider
            ? { type: 'defaultProvider' }
            : {
                type: 'removed',
                env: (this.userEnv = mockRemovedModelEnv(this.userEnv, providerId)),
              };
        return structuredClone(result);
      },
    ],
    [
      ['initialize', 'ext/client/attach'],
      () => {
        if (this.modelConfigurationScenario === 'unavailable') {
          throw new BridgeRpcError({ code: -32600, message: 'Not initialized' });
        }
        this.modelConfigurationScenario = 'ready';
        return {
          userAgent: 'mock',
          codexHome: MOCK_CODEX_HOME,
          platformFamily: 'unix',
          platformOs: 'android',
        };
      },
    ],
    [
      'account/login/cancel',
      async (params) => {
        return await this.accountLoginCancel(mockStringParam(params, 'loginId'));
      },
    ],
    [
      'account/read',
      async () => {
        return await this.accountRead();
      },
    ],
    [
      'account/rateLimits/read',
      async () => {
        return await this.accountRateLimitsRead();
      },
    ],
    [
      'account/logout',
      async () => {
        return await this.accountLogout();
      },
    ],
    [
      'ext/openAiAuth/status',
      async () => {
        const { account } = await this.accountRead();
        return { status: account ?? { type: 'required' } };
      },
    ],
    [
      'model/list',
      async () => {
        return await this.modelList();
      },
    ],
    [
      'i-mock/modelConfiguration/scenario',
      (params) => {
        const scenario = params?.scenario;
        switch (scenario) {
          case 'notInitialized':
            this.modelConfigurationScenario = 'unavailable';
            break;
          case 'readFailed':
            this.modelConfigurationScenario = 'readFailed';
            break;
          case 'ready':
            if (this.modelConfigurationScenario === 'unavailable') {
              this.modelConfigurationScenario = 'needsAttach';
            } else if (this.modelConfigurationScenario === 'readFailed') {
              this.modelConfigurationScenario = 'ready';
            }
            this.setModelLoadingDelay(false);
            break;
          default:
            throw new Error('未知模型配置场景');
        }
        return null;
      },
    ],
    [
      'i-mock/modelCatalog/scenario',
      (params) => {
        const scenario = mockStringParam(params, 'scenario');
        if (
          scenario !== 'normal' &&
          scenario !== 'duplicate' &&
          scenario !== 'unknown' &&
          scenario !== 'error' &&
          scenario !== 'slow' &&
          scenario !== 'retry'
        )
          throw new Error('未知目录场景');
        if (scenario === 'retry') this.modelCatalogRetryVersion += 1;
        this.modelCatalogScenario = scenario === 'retry' ? 'retryInitialError' : scenario;
        if (scenario !== 'slow') {
          this.selectedModelProvider = 'deepseek';
          this.selectedModel = 'deepseek-flash';
          this.selectedReasoningEffort =
            scenario === 'normal' || scenario === 'duplicate' ? null : 'high';
          // 手动目录场景显式把当前测试会话设为 DeepSeek，不是让全局默认值隐式改写所有线程。
          const activeThreadId = this.getState().view.activeSessionId;
          if (activeThreadId)
            this.threadModelContexts.set(activeThreadId, this.defaultModelContext());
        }
        return null;
      },
    ],
    [
      'i-mock/modelCatalog/publishOpenAi',
      () => {
        this.compactOpenAiCatalog = !this.compactOpenAiCatalog;
        this.notify('ext/modelCatalog/changed', { providerId: 'openai' });
        return null;
      },
    ],
    [
      'ext/modelCatalog/list',
      async (params) => {
        const providerId = mockStringParam(params, 'providerId');
        const scenario = this.modelCatalogScenario;
        if (providerId === 'deepseek' && scenario === 'retryInitialError') {
          this.modelCatalogScenario = 'retryDelayed';
          await new Promise((resolve) => setTimeout(resolve, 3000));
          throw new Error('Mock 模型目录连接超时');
        }
        if (providerId === 'deepseek' && scenario === 'error') throw new Error('Mock HTTP 401');
        if (providerId === 'deepseek' && (scenario === 'slow' || scenario === 'retryDelayed'))
          await new Promise((resolve) => setTimeout(resolve, 5000));
        const request = params as { source: { type: string; adapter?: string } };
        const host = request.source.type === 'host' || request.source.type === 'hostRefresh' || request.source.type === 'hostCurrent';
        if (providerId === 'opencode-go' && request.source.adapter === 'opencodeGo') {
          return { providerId, models: mockOpenCodeGoCatalog() };
        }
        return {
          providerId,
          models:
            providerId === 'openai' || providerId === 'deepseek'
              ? (await this.modelList(providerId)).data.filter((_, index) =>
                  providerId !== 'openai' || !this.compactOpenAiCatalog || index < 2,
                ).map((model) => {
                  const descriptor = modelDescriptorFromProtocol(model);
                  const declared =
                    (host || request.source.adapter === 'deepseek') &&
                    !(providerId === 'deepseek' && scenario === 'unknown');
                  return {
                    id: descriptor.id,
                    model: descriptor.model,
                    displayName: descriptor.displayName,
                    description: descriptor.description,
                    reasoning: declared
                      ? {
                          type: 'supported',
                          options: descriptor.supportedReasoningEfforts,
                          defaultEffort: descriptor.defaultReasoningEffort,
                          inputAliases:
                            providerId === 'deepseek'
                              ? { minimal: 'low', medium: 'high', xhigh: 'high', ultra: 'max' }
                              : {},
                        }
                      : { type: 'unknown' },
                    serviceTiers: descriptor.serviceTiers,
                    defaultServiceTier: descriptor.defaultServiceTier,
                    isDefault: host && descriptor.isDefault,
                    contextWindow: null,
                    maxOutputTokens: null,
                    inputModalities: model.inputModalities,
                    outputModalities: null,
                  };
                })
              : [],
        };
      },
    ],
    [
      'ext/thread/selectModel',
      async (params) => {
        const threadId = mockStringParam(params, 'threadId');
        const current = this.threadModelContexts.get(threadId);
        if (!current) throw new Error(`Mock 会话不存在: ${threadId}`);
        const selection = params as ThreadModelSelection;
        const state = this.getState().sessions[threadId];
        if (state?.agentTurnRunning && current.modelProvider !== selection.modelProvider) {
          const next: ThreadModelContext = { ...current, next: { type: 'pending', selection } };
          this.threadModelContexts.set(threadId, next);
          return next;
        }
        if (current.modelProvider !== selection.modelProvider && this.delayNextModelSelection) {
          this.delayNextModelSelection = false;
          await new Promise<void>((resolve) => setTimeout(resolve, 5_000));
        }
        return this.applyModelSelection(selection);
      },
    ],
    [
      'ext/thread/modelContext',
      (params) => {
        this.assertModelConfigurationReadable();
        const threadId = mockStringParam(params, 'threadId');
        const context = this.threadModelContexts.get(threadId);
        if (!context) throw new Error(`Mock 会话不存在: ${threadId}`);
        return { ...context };
      },
    ],
    [
      'i-mock/modelConfiguration/delayNextSelection',
      () => {
        this.delayNextModelSelection = true;
        return {};
      },
    ],
    [
      'i-mock/modelConfiguration/completeTurn',
      () => {
        this.updateSession({ agentTurnRunning: false, currentTurnId: null });
        return {};
      },
    ],
    [
      'i-mock/modelConfiguration/failNextSave',
      (params) => {
        const step = mockStringParam(params, 'step');
        if (step !== 'environment' && step !== 'definition') {
          throw new Error('未知模型设置保存阶段');
        }
        this.providerSettingsSaveFailure = step;
        return {};
      },
    ],
  ]);
}

import { onMount, untrack } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { STANDARD_SERVICE_TIER, type ModelServiceTier, type ReasoningEffort } from '@ririv/codex-api-adapter';
import type { BridgeClient } from '$lib/appServer';
import type { ThreadModelContext } from '$lib/appServer/api/thread';
import { isAppServerNotInitialized } from '$lib/appServer/runtime/rpc-error';
import { subscribeModelSelection } from '$lib/appServer/runtime/model-selection';
import { recordConfirmedThreadModel } from '$lib/appServer/runtime/model-switch-notice';
import { isMock } from '$lib/bridge/mockMode';
import * as m from '$lib/paraglide/messages.js';
import { hasOpenAiCredentials, type ComposerModelSnapshot } from '$lib/settings/chatAccess';
import { buildProviderModelGroups, type ProviderModelChoice, type ProviderModelGroup } from '$lib/settings/modelCatalog';
import { createModelReasoningPreferences } from '$lib/settings/modelReasoningPreferences';
import { openAiCredentialsFor } from '$lib/settings/openAiCredentials.svelte';
import {
  hasReasoningControls,
  reasoningCapabilityForWireApi,
  resolveReasoningEffort,
  type ProviderCatalogModel,
  type ReasoningCapability,
} from '$lib/settings/providerCatalog';
import { providerCatalogsFor, providerCatalogTargets } from '$lib/settings/providerModelCatalogs';
import { configuredModelWireApi, findModelProvider } from '$lib/settings/providers';
import { CHATGPT_PROVIDER_ENABLED } from '$lib/settings/providerAvailability';
import { settings } from '$lib/stores/settings.svelte';
import { buildSelectorSections } from './modelSelectorCatalog';
import { modelSelectionWritesFor, type ModelSwitchTarget } from './modelSelectionWrites';

type ServiceTierChoice = { type: 'standard' } | { type: 'catalog'; tier: ModelServiceTier };
type ModelChange =
  | { type: 'model' }
  | { type: 'reasoning'; effort: ReasoningEffort | null }
  | { type: 'speed'; tier: string };
type ModelReadState = 'loading' | 'ready' | 'serviceNotReady' | 'readFailed';
type ModelSwitch =
  | { type: 'idle' }
  | { type: 'switching' | 'waiting'; target: ModelSwitchTarget };

export function createModelSelectorState(
  bridge: BridgeClient,
  input: {
    threadId: () => string | null;
    onSnapshot: (snapshot: ComposerModelSnapshot) => void;
    onModelApplied: () => void;
  },
) {
  const directory = providerCatalogsFor(bridge);
  const openAiCredentials = openAiCredentialsFor(bridge);
  const openAiConnected = $derived(hasOpenAiCredentials(openAiCredentials.status));
  const modelThreadId = $derived(input.threadId());

  let modelReadState = $state<ModelReadState>('loading');
  let readThreadId = $state<string | null>(null);
  let isLoading = $derived(modelReadState === 'loading');
  const writes = modelSelectionWritesFor(bridge);
  const save = $derived(writes.read(modelThreadId)?.edit);
  const isSaving = $derived(save !== undefined);
  let errorMessage = $state<string | null>(null);
  let nextModel = $state.raw<ThreadModelContext['next']>(null);
  const nextModelState = $derived(nextModel?.type ?? null);
  const modelSwitch = $derived.by((): ModelSwitch => {
    if (save?.type === 'model') {
      return { type: 'switching', target: save.target };
    }
    if (readThreadId !== modelThreadId || !nextModel || nextModel.type === 'failed') return { type: 'idle' };
    return {
      type: nextModel.type === 'pending' ? 'waiting' : 'switching',
      target: nextModel.selection,
    };
  });
  const modelSwitchLabel = $derived(
    modelSwitch.type === 'switching' ? m.model_selector_switching()
      : modelSwitch.type === 'waiting' ? m.model_selector_waiting_to_switch() : null,
  );
  let providerEnv = $state.raw<Record<string, string>>({});
  let environmentRead: Promise<Record<string, string>> | null = null;
  let directoryTargets = $state.raw<ReturnType<typeof providerCatalogTargets>>([]);

  function canListProvider(providerId: string) {
    return providerId !== 'openai' || openAiConnected;
  }

  const directorySections = $derived(
    directoryTargets.filter(({ provider }) => canListProvider(provider.id))
      .map((target) => ({ target, state: directory.read(target) })),
  );
  const modelGroups = $derived.by(() => {
    const catalogs = new SvelteMap<string, ProviderCatalogModel[]>(
      directorySections.flatMap(({ target, state }) =>
        state && 'models' in state ? [[target.provider.id, state.models]] : [],
      ),
    );
    return buildProviderModelGroups({
      selectedProviderId: currentProviderId,
      selectedModelId: currentModelId,
      catalogs,
      env: providerEnv,
    }).filter(({ providerId }) => canListProvider(providerId));
  });
  const modelSections = $derived(buildSelectorSections(
    modelGroups,
    directorySections,
    settings.modelConnectionPreferences,
    (providerId, modelId) => settings.isModelChoiceEnabled(providerId, modelId),
  ));
  let currentProviderId = $state('openai');
  let currentModelId = $state<string | null>(null);
  let currentReasoningEffort = $state<ReasoningEffort | null>(null);
  let currentServiceTier = $state<string | null>(null);

  let currentModel = $derived(resolveCurrentModel(modelGroups, currentProviderId, currentModelId));
  let currentModelUnavailable = $derived.by(() => {
    if (modelReadState !== 'ready' || !canListProvider(currentProviderId) || !currentModelId || currentModel)
      return false;
    const directory = directorySections.find(({ target }) => target.provider.id === currentProviderId);
    return !directory || directory.state?.type === 'ready';
  });
  let currentReasoningCapability = $derived(reasoningForSelection(currentModel));
  let visibleReasoningEffort = $derived(
    resolveReasoningEffort(currentReasoningCapability, currentReasoningEffort),
  );
  let hasReasoning = $derived(hasReasoningControls(currentReasoningCapability));
  let hasReasoningToggle = $derived(currentReasoningCapability.type === 'toggle');
  let visibleReasoningOptions = $derived(
    currentReasoningCapability.type === 'toggle'
      ? ['none']
      : reasoningOptions(currentReasoningCapability).map((option) => option.reasoningEffort),
  );

  const emptyCatalogState = $derived.by(() => {
    const { disabled } = settings.modelConnectionPreferences;
    if (modelGroups.some(({ providerId }) => !disabled.includes(providerId))) return 'allModelsDisabled';
    if (modelGroups.length > 0 || directorySections.some(({ state }) => state?.type !== 'ready')) {
      return 'allConnectionsDisabled';
    }
    return 'empty';
  });

  // 实际线程变化只重新读取线程配置，不等待远程目录，也不把流式快照当作切换。
  $effect(() => {
    const targetThreadId = modelThreadId;
    untrack(() => void loadModelState(targetThreadId));
  });

  $effect(() => {
    if (CHATGPT_PROVIDER_ENABLED) void openAiCredentials.ensureLoaded();
  });

  $effect(() => {
    if (!openAiConnected) return;
    const target = directoryTargets.find(({ provider }) => provider.id === 'openai');
    if (target && !directory.read(target)) untrack(() => void directory.request(target, 'reuse'));
  });

  $effect(() => {
    const threadId = modelThreadId;
    const snapshot: ComposerModelSnapshot =
      readThreadId !== threadId || modelReadState === 'loading' || isSaving
        ? { type: 'loading', threadId }
        : modelReadState !== 'ready'
          ? { type: 'unavailable', threadId }
          : {
              type: 'ready',
              threadId,
              providerId: currentProviderId,
              inputModalities: currentModel?.catalogModel?.inputModalities ?? undefined,
            };
    untrack(() => input.onSnapshot(snapshot));
  });

  let appliedProviderRevision = settings.providerConfigurationRevision;
  $effect(() => {
    const revision = settings.providerConfigurationRevision;
    if (revision === appliedProviderRevision) return;
    appliedProviderRevision = revision;
    // 保存后只更新本地清单和变更连接，不重新读取线程。
    untrack(() => {
      const env = settings.committedProviderEnvironment(bridge);
      if (env) {
        environmentRead = Promise.resolve(env);
        setProviderEnvironment(env, 'reuse');
      }
    });
  });

  onMount(() => {
    const unsubscribeModel = subscribeModelSelection((changedThreadId) => {
      if (changedThreadId !== modelThreadId) return;
      // 生效通知可能先于提交应答，提交结束后读取，避免迟到的应答覆盖新快照。
      const pending = writes.read(changedThreadId);
      if (!pending) return void refreshThreadModel(changedThreadId);
      const version = loadVersion;
      void pending.settled.then(() => {
        // 正在打开的会话会在同一次写入后自行读取，不再重复刷新。
        if (version === loadVersion && changedThreadId === modelThreadId && modelReadState !== 'loading')
          void refreshThreadModel(changedThreadId);
      });
    });
    let removeDebugListener = () => {};
    if (import.meta.env.DEV) {
      const handleReload = (event: Event) => {
        const { detail } = event as CustomEvent<{
          type: 'loading' | 'refresh' | 'initial' | 'reconnect';
        }>;
        if (detail?.type === 'loading') {
          modelReadState = 'loading';
          return;
        }
        if (detail?.type === 'initial') {
          // 真机首次读取失败时没有已加载的模型，不能沿用上一个场景的模型和档位。
          clearModelSnapshot();
        }
        if (detail?.type === 'reconnect') {
          void loadModelState(modelThreadId, 'attach', 'refresh');
        } else if (detail?.type === 'refresh' || detail?.type === 'initial') {
          void loadModelState(modelThreadId, 'read', 'refresh');
        }
      };
      window.addEventListener('debug/model/reload', handleReload);
      removeDebugListener = () => {
        window.removeEventListener('debug/model/reload', handleReload);
      };
    }
    return () => {
      loadVersion++;
      unsubscribeModel();
      removeDebugListener();
    };
  });

  function showThreadModel(thread: string, context: ThreadModelContext) {
    const confirmed = resolveCurrentModel(modelGroups, context.modelProvider, context.model);
    recordConfirmedThreadModel(bridge, thread, context, confirmed?.displayName ?? null);
    nextModel = context.next ?? null;
    currentProviderId = context.modelProvider;
    currentModelId = context.model;
    currentReasoningEffort = context.reasoningEffort;
    currentServiceTier = context.serviceTier;
  }

  async function refreshThreadModel(targetId: string) {
    if (modelReadState !== 'ready') {
      // 切换过程中重开会话，第一次读取可能正好落在卸载与恢复之间。
      await loadModelState(targetId);
      return;
    }
    // 较早通知触发的读取可晚于新读取或用户提交，不能用旧快照倒退当前模型。
    const version = ++loadVersion;
    try {
      const context = await bridge.threadModelContext(targetId);
      if (version !== loadVersion || modelThreadId !== targetId) return;
      showThreadModel(targetId, context);
      errorMessage = null;
    } catch {
      if (version === loadVersion && modelThreadId === targetId)
        errorMessage = m.model_selector_update_unconfirmed();
    }
  }

  function resolveCurrentModel(
    groups: ProviderModelGroup[],
    providerId: string,
    modelId: string | null,
  ) {
    const models = groups.find((group) => group.providerId === providerId)?.models ?? [];
    if (modelId) return models.find((model) => model.model === modelId) ?? null;
    return models.find((model) => model.catalogModel?.isDefault) ?? models[0] ?? null;
  }

  let loadVersion = 0;

  function clearModelSnapshot() {
    directoryTargets = [];
    currentProviderId = 'openai';
    currentModelId = null;
    currentReasoningEffort = null;
    currentServiceTier = null;
    providerEnv = {};
    nextModel = null;
  }

  function setProviderEnvironment(
    env: Record<string, string>,
    intent: 'reuse' | 'refresh',
  ) {
    providerEnv = env;
    const targets = providerCatalogTargets(env);
    directoryTargets = targets;
    for (const target of targets) {
      if (!canListProvider(target.provider.id)) continue;
      void directory.request(target, intent);
    }
  }

  function readProviderEnvironment(intent: 'reuse' | 'refresh') {
    // 连接配置属于宿主，不属于会话。快速切换共享同一次读取；显式刷新才重新查宿主。
    if (intent === 'reuse' && environmentRead) return environmentRead;
    const request = bridge.loadUserEnv();
    environmentRead = request;
    void request.catch(() => {
      if (environmentRead === request) environmentRead = null;
    });
    return request;
  }

  async function loadModelState(
    targetThreadId: string | null,
    retry: 'read' | 'attach' = 'read',
    intent: 'reuse' | 'refresh' = 'reuse',
  ) {
    const version = ++loadVersion;
    const revision = settings.providerConfigurationRevision;
    nextModel = null;
    readThreadId = targetThreadId;
    modelReadState = 'loading';
    errorMessage = null;
    let needsAttach = retry === 'attach';

    try {
      // 跨供应商保存可能暂时卸载宿主线程；切回或重新挂载时等待同一写入再读取。
      const pending = writes.read(targetThreadId);
      if (pending) {
        await pending.settled;
        if (version !== loadVersion || targetThreadId !== modelThreadId) return;
      }
      if (needsAttach) {
        await bridge.attachToAppServer();
        if (version !== loadVersion) return;
        needsAttach = false;
      }
      const [selection, readEnv] = await Promise.all([
        targetThreadId === null
          ? bridge.modelConfigurationRead().then((config) => ({ type: 'default' as const, config }))
          : bridge.threadModelContext(targetThreadId).then((context) => ({
              type: 'thread' as const,
              threadId: targetThreadId,
              context,
            })),
        readProviderEnvironment(intent),
      ]);
      if (version !== loadVersion) return;
      // 异步读取期间如果保存了配置，遵循新快照，避免旧读取覆盖已发布配置。
      const savedEnv =
        revision === settings.providerConfigurationRevision
          ? null
          : settings.committedProviderEnvironment(bridge);
      const env = savedEnv ?? readEnv;
      if (selection.type === 'thread') showThreadModel(selection.threadId, selection.context);
      else {
        nextModel = null;
        const modelConfiguration = selection.config;
        currentProviderId = modelConfiguration.modelProvider ?? env.LLM_PROVIDER ?? 'openai';
        currentModelId = modelConfiguration.model;
        currentReasoningEffort = modelConfiguration.reasoningEffort;
        currentServiceTier = modelConfiguration.serviceTier;
      }
      setProviderEnvironment(env, intent);
      modelReadState = 'ready';
    } catch (error) {
      if (version !== loadVersion) return;
      clearModelSnapshot();
      modelReadState =
        needsAttach || isAppServerNotInitialized(error) ? 'serviceNotReady' : 'readFailed';
    }
  }

  function reasoningForSelection(model: ProviderModelChoice | null): ReasoningCapability {
    if (!model?.catalogModel) return { type: 'unknown' };
    const provider = findModelProvider(model.providerId);
    if (!provider) throw new Error('模型选择不属于已注册连接');
    return reasoningCapabilityForWireApi(
      model.catalogModel.reasoning,
      configuredModelWireApi(provider, providerEnv),
      provider.id,
    );
  }

  function reasoningOptions(capability: ReasoningCapability) {
    return capability.type === 'supported' ? capability.options : [];
  }

  function serviceTierChoices(model: ProviderCatalogModel): ServiceTierChoice[] {
    if (model.serviceTiers.length === 0) {
      return [];
    }
    return [
      { type: 'standard' },
      ...model.serviceTiers.map((tier) => ({ type: 'catalog' as const, tier })),
    ];
  }

  async function applyModelChange(model: ProviderModelChoice, change: ModelChange) {
    if (modelReadState !== 'ready' || readThreadId !== modelThreadId ||
      !canListProvider(model.providerId)) return;
    const targetThreadId = modelThreadId;
    const finish = writes.tryBegin(targetThreadId, change.type === 'model'
      ? { type: 'model', target: { modelProvider: model.providerId, model: model.model } }
      : { type: 'options' });
    if (!finish) return;
    errorMessage = null;
    const version = ++loadVersion;
    try {
      const applied = await saveModelConfiguration(model, change, targetThreadId);
      if (version !== loadVersion || targetThreadId !== modelThreadId) return;
      if (applied.type === 'thread') {
        if (targetThreadId) showThreadModel(targetThreadId, applied.context);
      } else {
        currentProviderId = applied.context.modelProvider;
        currentModelId = applied.context.model;
        currentReasoningEffort = applied.context.reasoningEffort;
        currentServiceTier = applied.context.serviceTier;
      }
      if (change.type === 'model' && !(applied.type === 'thread' && applied.context.next?.type === 'failed'))
        input.onModelApplied();
    } catch (error) {
      if (version === loadVersion && targetThreadId === modelThreadId) {
        errorMessage = error instanceof Error ? error.message : m.model_selector_save_failed();
      }
    } finally {
      finish();
    }
  }

  async function saveModelConfiguration(
    model: ProviderModelChoice,
    change: ModelChange,
    targetThreadId: string | null,
  ) {
    const preferences = createModelReasoningPreferences(localStorage, {
      source: isMock ? 'mock' : 'runtime',
      codexHome: bridge.getCodexHome(),
      threadId: targetThreadId,
    });
    const selected = modelSettings(model);

    // 切换模型只读目标模型的覆盖值；空值交给模型默认行为，不固化目录的当前默认档。
    const reasoningEffort =
      change.type === 'reasoning'
        ? change.effort
        : selected
          ? selected.reasoningEffort
          : resolveRememberedReasoning(model, preferences.read(model));
    const target = {
      model: model.model,
      modelProvider: model.providerId,
      serviceTier:
        change.type === 'speed'
          ? change.tier
          : model.catalogModel?.serviceTiers.length
            ? selected?.serviceTier ?? null
            : null,
      reasoningEffort,
    };
    if (targetThreadId) {
      // 供应商由连接保存接口定义，切换会话模型不重写连接。
      const context = await bridge.selectThreadModelConfiguration({
        threadId: targetThreadId,
        ...target,
      });
      if (change.type === 'reasoning' && context.next?.type !== 'failed')
        preferences.write(model, change.effort);
      return { type: 'thread' as const, context };
    }
    await bridge.modelConfigurationWrite([
      { type: 'selectProvider', modelProvider: model.providerId },
      { type: 'selectModel', model: model.model },
      { type: 'setReasoningEffort', reasoningEffort },
      { type: 'setServiceTier', serviceTier: target.serviceTier },
    ]);
    if (change.type === 'reasoning') preferences.write(model, change.effort);
    return { type: 'global' as const, context: target };
  }

  function resolveRememberedReasoning(model: ProviderModelChoice, effort: ReasoningEffort | null) {
    return effort === null ? null : resolveReasoningEffort(reasoningForSelection(model), effort);
  }

  function isCurrentModel(model: ProviderModelChoice) {
    return currentModel?.providerId === model.providerId && currentModel.model === model.model;
  }

  function switchForModel(model: ProviderModelChoice) {
    if (modelSwitch.type === 'idle') return null;
    const { target } = modelSwitch;
    return target.modelProvider === model.providerId && target.model === model.model
      ? modelSwitch.type : null;
  }

  function modelSettings(model: ProviderModelChoice) {
    const pending = nextModel && nextModel.type !== 'failed' ? nextModel.selection : null;
    if (pending?.modelProvider === model.providerId && pending.model === model.model) return pending;
    if (isCurrentModel(model)) {
      return { reasoningEffort: currentReasoningEffort, serviceTier: currentServiceTier };
    }
    return null;
  }

  function selectedReasoningEffort(model: ProviderModelChoice) {
    return resolveReasoningEffort(
      reasoningForSelection(model),
      modelSettings(model)?.reasoningEffort ?? null,
    );
  }

  function serviceTierValue(choice: ServiceTierChoice) {
    return choice.type === 'standard' ? STANDARD_SERVICE_TIER : choice.tier.id;
  }
  function isCurrentServiceTierChoice(model: ProviderModelChoice, choice: ServiceTierChoice) {
    const selected = modelSettings(model);
    if (!selected) return false;
    if (choice.type === 'standard') {
      return selected.serviceTier === STANDARD_SERVICE_TIER;
    }
    return (selected.serviceTier ?? model.catalogModel?.defaultServiceTier) === choice.tier.id;
  }

  const menu = {
    get readState() { return modelReadState; },
    get saveState() { return isSaving ? 'saving' as const : 'ready' as const; },
    get errorMessage() { return errorMessage; },
    get nextModelState() { return nextModelState; },
    get modelSwitch() { return modelSwitch; },
    get modelSwitchLabel() { return modelSwitchLabel; },
    get emptyCatalogState() { return emptyCatalogState; },
    get modelSections() { return modelSections; },
    get currentModelUnavailable() { return currentModelUnavailable; },
    get currentModel() { return currentModel; },
    reasoningForSelection,
    isCurrentModel,
    switchForModel,
    selectedReasoningEffort,
    serviceTierChoices,
    serviceTierValue,
    isCurrentServiceTierChoice,
    applyModelChange,
    retryRead() {
      void loadModelState(modelThreadId, modelReadState === 'serviceNotReady' ? 'attach' : 'read', 'refresh');
    },
    retryCatalog(target: (typeof directoryTargets)[number]) {
      if (canListProvider(target.provider.id)) void directory.request(target, 'refresh');
    },
  };

  return {
    menu,
    get isLoading() { return isLoading; },
    get isSaving() { return isSaving; },
    get currentModel() { return currentModel; },
    get currentProviderId() { return currentProviderId; },
    get hasReasoning() { return hasReasoning; },
    get hasReasoningToggle() { return hasReasoningToggle; },
    get visibleReasoningEffort() { return visibleReasoningEffort; },
    get visibleReasoningOptions() { return visibleReasoningOptions; },
  };
}

export type ModelSelectorMenuState = ReturnType<typeof createModelSelectorState>['menu'];

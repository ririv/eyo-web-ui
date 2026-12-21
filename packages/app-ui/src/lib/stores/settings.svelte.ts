import type { BridgeClient } from '../appServer';
import { COMPOSER_PET_STORAGE_KEY } from '../viewport/composerPet';
import type { UserInstructionsSnapshot } from '../appServer/api/user-instructions';
import type {
  ThemeDefinition,
  ThemeRuntime,
  ThemeScheme,
  ThemeSchemePreference,
} from '@ririv/theme-runtime';
import {
  findModelProvider,
  isModelProviderConfigurable,
  isModelWireApiAvailable,
  providerEnvKey,
  resolveWireApi,
  type WireApi,
} from '../settings/providers';
import type { ApiProviderId } from '../settings/providers';
import { applyAppLocale, readLanguagePreference, systemLocale, type AppLanguagePreference } from '../startup/preferences';
import {
  readStoredThemeOrder,
  writeBrowserSchemePreference,
  writeStoredThemeIds,
  writeStoredThemeOrder,
} from '../theme/appThemePreferenceStorage';
import { mergeThemeOrder, themeStackFromList } from '../theme/themeListOrder';
import {
  appAccentPreference, DEFAULT_ACCENT_PALETTE, type AccentPaletteState, type AccentSelection, type CustomAccent,
  type CustomAccentColors,
} from '../theme/accentPreference';
import { DEFAULT_APP_ACCENT } from '../theme/appThemeTokens';
import {
  DISABLED_MODEL_CHOICES_STORAGE_KEY,
  LANGUAGE_STORAGE_KEY,
  MODEL_CONNECTION_PREFERENCES_STORAGE_KEY,
} from '../storageKeys';

import { readModelInventory, type ModelInventory } from '../settings/modelInventory';
import { readDisabledModelChoices, type DisabledModelChoice } from '../settings/disabledModelChoices';
import {
  DEFAULT_MODEL_CONNECTION_PREFERENCES,
  readModelConnectionPreferences,
  reorderModelConnections,
  setModelConnectionEnabled,
  type ModelConnectionPreferences,
} from '../settings/modelConnectionPreferences';

type ProviderSettings = {
  providerId: string;
  apiKey: string;
  modelId: string;
  baseUrl: string;
  wireApi: WireApi;
  modelInventory: string;
  standaloneWebSearch?: boolean;
};

export type ProviderModelSelection = { modelId: string; modelInventory: ModelInventory };

export type ProviderSettingsSaveStep = 'environment' | 'definition';

export class ProviderSettingsSaveError extends Error {
  constructor(readonly step: ProviderSettingsSaveStep) {
    super('模型连接保存未完成');
    this.name = 'ProviderSettingsSaveError';
  }
}

export type UserInstructionsLoadState =
  | { type: 'loading' }
  | { type: 'ready'; snapshot: UserInstructionsSnapshot }
  | { type: 'error'; error: Error };

/**
 * 设置的统一读写入口。
 *
 * 之前每个面板各自 onMount 读取、再用 $effect 自动回写，
 * 还要靠 setTimeout 兜住初始化时的误写。这里改成显式 setter：
 * 只有用户操作才会落盘，读取过程不产生任何写入。
 */
class SettingsStore {
  loaded = $state(false);

  language = $state<AppLanguagePreference>('auto');
  composerPetEnabled = $state(
    typeof window !== 'undefined' && localStorage.getItem(COMPOSER_PET_STORAGE_KEY) === 'true',
  );
  schemePreference = $state<ThemeSchemePreference>('system');
  /** 已注册的全部主题。 */
  themes = $state<ThemeDefinition[]>([]);
  /** 用户启用的主题 ID，从下往上叠加；可能包含尚未注册的主题。 */
  themeStack = $state<string[]>([]);
  /** 设置页主题列表保存的顺序，从上到下；可能包含尚未注册的主题。 */
  themeOrder = $state<readonly string[]>([]);
  themeScheme = $state<ThemeScheme>('light');
  accentPalette = $state.raw<AccentPaletteState>(DEFAULT_ACCENT_PALETTE);
  themeDefaultAccent = $state<string>(DEFAULT_APP_ACCENT.light);
  userInstructions = $state('');
  savedUserInstructions = $state('');
  userInstructionsLoadState = $state<UserInstructionsLoadState>({ type: 'loading' });

  /** 当前正在设置页编辑的提供商，不代表当前线程或全局默认选择。 */
  editingProvider = $state('openai');
  providerSaveState = $state<'idle' | 'saving'>('idle');
  apiKey = $state('');
  modelId = $state('');
  modelInventory = $state<ModelInventory>({ manual: [], excluded: [], order: [] });
  baseUrl = $state('');
  wireApi = $state<WireApi>('responses');
  standaloneWebSearch = $state(true);

  #bridge: BridgeClient | null = null;
  #loading: Promise<void> | null = null;
  #env = $state<Record<string, string>>({});
  #committedProviderEnv = $state.raw<Record<string, string>>({});
  #savedProviderSettings = $state<ProviderSettings | null>(null);
  #pendingModelDraft = $state(false);
  #providerConfigurationRevision = $state(0);
  #modelConnectionPreferences = $state<ModelConnectionPreferences>(
    DEFAULT_MODEL_CONNECTION_PREFERENCES,
  );
  #disabledModelChoices = $state.raw<readonly DisabledModelChoice[]>([]);
  #theme: ThemeRuntime | null = null;

  /** 模型连接完整保存成功后变化；读取配置、编辑草稿和保存失败不发布变更。 */
  get providerConfigurationRevision(): number {
    return this.#providerConfigurationRevision;
  }

  /** 只交给绑定到同一宿主的消费者，不读取编辑草稿或未完成的写入。 */
  committedProviderEnvironment(bridge: BridgeClient): Record<string, string> | null {
    return this.#bridge === bridge ? this.#committedProviderEnv : null;
  }

  get modelConnectionPreferences(): ModelConnectionPreferences {
    return this.#modelConnectionPreferences;
  }

  isModelChoiceEnabled(providerId: string, modelId: string) {
    return !this.#disabledModelChoices.some(
      (entry) => entry.providerId === providerId && entry.modelId === modelId,
    );
  }

  setModelChoiceEnabled(providerId: string, modelId: string, enabled: boolean) {
    if (this.isModelChoiceEnabled(providerId, modelId) === enabled) return;
    // 与连接开关一样，只管理选择器里的可见选项，不改写会话或宿主默认配置。
    const choices = enabled
      ? this.#disabledModelChoices.filter(
          (entry) => entry.providerId !== providerId || entry.modelId !== modelId,
        )
      : [...this.#disabledModelChoices, { providerId, modelId }];
    localStorage.setItem(DISABLED_MODEL_CHOICES_STORAGE_KEY, JSON.stringify(choices));
    this.#disabledModelChoices = choices;
  }

  #saveModelConnectionPreferences(preferences: ModelConnectionPreferences) {
    localStorage.setItem(MODEL_CONNECTION_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
    this.#modelConnectionPreferences = preferences;
  }

  reorderModelConnections(orderedIds: string[]) {
    this.#saveModelConnectionPreferences(
      reorderModelConnections(this.#modelConnectionPreferences, orderedIds),
    );
  }

  setModelConnectionEnabled(providerId: string, enabled: boolean) {
    this.#saveModelConnectionPreferences(
      setModelConnectionEnabled(this.#modelConnectionPreferences, providerId, enabled),
    );
  }

  bindThemes(theme: ThemeRuntime): () => void {
    if (this.#theme) throw new Error('设置 Store 已绑定主题服务');

    // 先完成可能失败的恢复，再提交绑定，保证主题恢复界面可以重试。
    appAccentPreference.restore(localStorage);
    this.accentPalette = appAccentPreference.getState();
    this.themeOrder = readStoredThemeOrder();
    this.#theme = theme;

    const sync = () => {
      const snapshot = theme.getSnapshot();
      this.schemePreference = snapshot.schemePreference;
      this.themeScheme = snapshot.scheme;
      this.themes = theme.listThemes();
      this.themeStack = [...snapshot.themeIds];
      this.themeDefaultAccent = theme.resolveTokens(snapshot.scheme, 'before-preference')['--color-accent'];
    };
    sync();
    const unsubscribe = theme.subscribe(sync);
    return () => {
      unsubscribe();
      if (this.#theme === theme) this.#theme = null;
    };
  }

  /** 多个入口都可能展示设置，读取只做一次，避免重复往返。 */
  ensureLoaded(bridge: BridgeClient) {
    this.#loading ??= this.load(bridge).catch((error) => {
      this.#loading = null;
      throw error;
    });
    return this.#loading;
  }

  async load(bridge: BridgeClient) {
    this.#bridge = bridge;

    const [env, modelConfiguration] = await Promise.all([
      bridge.loadUserEnv(),
      bridge.modelConfigurationRead(),
      this.#loadUserInstructions(bridge),
    ]);

    this.#env = env;
    this.#committedProviderEnv = env;
    this.editingProvider = modelConfiguration.modelProvider ?? env['LLM_PROVIDER'] ?? 'openai';
    this.#loadProviderFields(this.editingProvider);

    this.language = readLanguagePreference();
    this.#modelConnectionPreferences = readModelConnectionPreferences(
      localStorage.getItem(MODEL_CONNECTION_PREFERENCES_STORAGE_KEY),
    );
    this.#disabledModelChoices = readDisabledModelChoices(
      localStorage.getItem(DISABLED_MODEL_CHOICES_STORAGE_KEY),
    );

    this.loaded = true;
  }

  setLanguage(value: AppLanguagePreference) {
    this.language = value;
    localStorage.setItem(LANGUAGE_STORAGE_KEY, value);
    applyAppLocale(value === 'auto' ? systemLocale() : value);
  }

  setSchemePreference(preference: ThemeSchemePreference) {
    this.#requiredTheme().setSchemePreference(preference);
    writeBrowserSchemePreference(preference);
  }

  /** 按设置页列表（从上到下）保存顺序，启用的主题按同样顺序叠加。 */
  /** list 与 enabled 只含已注册主题；未注册但仍启用的主题保留原位置与启用状态。 */
  arrangeThemes(list: readonly string[], enabled: ReadonlySet<string>) {
    const theme = this.#requiredTheme();
    const visible = new Set(list);
    const hiddenEnabled = theme.getSnapshot().themeIds.filter((id) => !visible.has(id));
    this.themeOrder = mergeThemeOrder(list, this.themeOrder, hiddenEnabled);
    theme.setThemeIds(themeStackFromList(this.themeOrder, new Set([...enabled, ...hiddenEnabled])));
    writeStoredThemeIds(theme.getSnapshot().themeIds);
    writeStoredThemeOrder(this.themeOrder);
  }

  setAccentSelection(selection: AccentSelection) {
    appAccentPreference.select(selection, localStorage);
    this.accentPalette = appAccentPreference.getState();
  }

  addCustomAccent(colors: CustomAccentColors) {
    const added = appAccentPreference.add(colors, localStorage);
    this.accentPalette = appAccentPreference.getState();
    return added;
  }

  replaceCustomAccent(id: string, colors: CustomAccentColors) {
    const replaced = appAccentPreference.replace(id, colors, localStorage);
    this.accentPalette = appAccentPreference.getState();
    return replaced;
  }

  removeCustomAccent(custom: CustomAccent) {
    appAccentPreference.remove(custom, localStorage);
    this.accentPalette = appAccentPreference.getState();
  }

  resetInvalidAccentPalette() {
    appAccentPreference.resetInvalid(localStorage);
    this.accentPalette = appAccentPreference.getState();
  }

  setComposerPetEnabled(enabled: boolean) {
    localStorage.setItem(COMPOSER_PET_STORAGE_KEY, String(enabled));
    this.composerPetEnabled = enabled;
  }

  setUserInstructions(value: string) {
    this.userInstructions = value;
  }

  /** 用户指令只在用户明确保存时写入当前生效的指令文件。 */
  async saveUserInstructions() {
    const bridge = this.#bridge;
    if (!bridge) throw new Error('设置 Store 尚未绑定 Bridge');
    const loadState = this.userInstructionsLoadState;
    if (loadState.type !== 'ready') throw new Error('用户指令尚未加载完成');

    const submittedText = this.userInstructions;
    const saved = await bridge.userInstructionsWrite(loadState.snapshot, submittedText);
    // 保存结果只更新基准，不能覆盖请求期间产生的新草稿。
    if (this.userInstructions === submittedText) this.userInstructions = saved.text;
    this.savedUserInstructions = saved.text;
    this.userInstructionsLoadState = { type: 'ready', snapshot: saved };
  }

  async reloadUserInstructions() {
    const bridge = this.#bridge;
    if (!bridge) throw new Error('设置 Store 尚未绑定 Bridge');
    await this.#loadUserInstructions(bridge);
  }

  async #loadUserInstructions(bridge: BridgeClient) {
    this.userInstructionsLoadState = { type: 'loading' };
    try {
      const userInstructions = await bridge.userInstructionsRead();
      this.userInstructions = userInstructions.text;
      this.savedUserInstructions = userInstructions.text;
      this.userInstructionsLoadState = { type: 'ready', snapshot: userInstructions };
    } catch (error) {
      const loadError = error instanceof Error ? error : new Error(String(error));
      this.userInstructionsLoadState = { type: 'error', error: loadError };
    }
  }

  /** 只反映已落盘的密钥，不代表已验证连接，也不包含当前草稿。 */
  hasSavedProviderKey(providerId: string): boolean {
    return Boolean(this.#env[providerEnvKey(providerId, 'API_KEY')]?.trim());
  }

  hasSavedProviderConfiguration(providerId: string): boolean {
    return (
      this.hasSavedProviderKey(providerId) ||
      Object.hasOwn(this.#env, providerEnvKey(providerId, 'BASE_URL'))
    );
  }

  /**
   * 切换正在编辑的提供商，只切换表单上下文。
   * 当前模型由输入区选择器负责，这里不能写入 model_provider 或 model。
   */
  setEditingProvider(value: string) {
    if (this.providerSaveState === 'saving') throw new Error('提供商配置正在保存');
    if (value === this.editingProvider) return;
    if (this.providerSettingsModified) throw new Error('切换提供商前必须先处理未保存的配置');

    this.editingProvider = value;
    this.#loadProviderFields(value);
  }

  setWireApi(value: WireApi) {
    this.wireApi = value;
  }

  setStandaloneWebSearch(value: boolean) {
    this.standaloneWebSearch = value;
  }

  setApiKey(value: string) {
    this.apiKey = value;
  }

  setModelId(value: string) {
    this.modelId = value;
  }

  setModelInventory(value: ModelInventory) {
    this.modelInventory = value;
  }

  setPendingModelDraft(pending: boolean) {
    this.#pendingModelDraft = pending;
  }

  get hasPendingModelDraft(): boolean {
    return this.#pendingModelDraft;
  }

  setBaseUrl(value: string) {
    this.baseUrl = value;
  }

  get providerSettingsModified(): boolean {
    return this.#pendingModelDraft || this.providerConfigurationModified;
  }

  get providerConfigurationModified(): boolean {
    const saved = this.#savedProviderSettings;
    if (!saved) return false;
    const current = this.#snapshot();
    return (
      saved.providerId !== current.providerId ||
      saved.apiKey !== current.apiKey ||
      saved.modelId !== current.modelId ||
      saved.baseUrl !== current.baseUrl ||
      saved.wireApi !== current.wireApi ||
      saved.standaloneWebSearch !== current.standaloneWebSearch ||
      saved.modelInventory !== current.modelInventory
    );
  }

  discardProviderSettings() {
    this.#loadProviderFields(this.editingProvider);
  }

  /** 连接字段可自动保存；未确认的行内模型草稿不进入提交。 */
  async saveProviderSettings(models?: ProviderModelSelection) {
    if (this.providerSaveState === 'saving') throw new Error('提供商配置正在保存');
    this.providerSaveState = 'saving';
    try {
      await this.#writeProviderSettings(models);
    } finally {
      this.providerSaveState = 'idle';
    }
  }

  async removeProviderConnection(providerId: ApiProviderId) {
    const bridge = this.#bridge;
    if (!bridge) throw new Error('设置 Store 尚未绑定 Bridge');
    if (this.providerSaveState === 'saving') throw new Error('提供商配置正在更新');
    this.providerSaveState = 'saving';
    try {
      const result = await bridge.removeModelConnection(providerId);
      if (result.type === 'removed') {
        this.#env = result.env;
        this.#committedProviderEnv = result.env;
        this.#providerConfigurationRevision += 1;
        if (this.editingProvider === providerId) this.#loadProviderFields(providerId);
        this.setModelConnectionEnabled(providerId, true);
        const choices = this.#disabledModelChoices.filter((entry) => entry.providerId !== providerId);
        localStorage.setItem(DISABLED_MODEL_CHOICES_STORAGE_KEY, JSON.stringify(choices));
        this.#disabledModelChoices = choices;
      }
      return result;
    } finally {
      this.providerSaveState = 'idle';
    }
  }

  async #writeProviderSettings(models?: ProviderModelSelection) {
    const bridge = this.#bridge;
    if (!bridge) throw new Error('设置 Store 尚未绑定 Bridge');

    const values = this.#snapshot();
    if (models) {
      values.modelId = models.modelId;
      values.modelInventory = JSON.stringify(models.modelInventory);
    }
    const provider = findModelProvider(values.providerId);
    if (
      provider?.auth !== 'api' ||
      !isModelProviderConfigurable(provider) ||
      !isModelWireApiAvailable(values.wireApi)
    ) {
      throw new Error('当前构建不允许保存该模型连接');
    }
    const result = await bridge.saveModelConnection({
      ...values,
      providerId: provider.id,
      modelInventory: models ? $state.snapshot(models.modelInventory) : $state.snapshot(this.modelInventory),
    });
    switch (result.type) {
      case 'environmentFailed':
        throw new ProviderSettingsSaveError('environment');
      case 'definitionFailed':
        throw new ProviderSettingsSaveError('definition');
      case 'saved':
        if (models) {
          this.modelId = models.modelId;
          this.modelInventory = models.modelInventory;
        }
        this.#env = result.env;
        this.#savedProviderSettings = values;
        this.#committedProviderEnv = result.env;
        this.#providerConfigurationRevision += 1;
        break;
      default:
        throw new Error('宿主返回了未知的模型连接保存结果');
    }
  }

  #snapshot(): ProviderSettings {
    return {
      providerId: this.editingProvider,
      apiKey: this.apiKey,
      modelId: this.modelId,
      baseUrl: this.baseUrl,
      wireApi: this.wireApi,
      modelInventory: JSON.stringify(this.modelInventory),
      ...(this.editingProvider === 'deepseek' && { standaloneWebSearch: this.standaloneWebSearch }),
    };
  }

  #loadProviderFields(providerId: string) {
    this.#pendingModelDraft = false;
    const preset = findModelProvider(providerId);
    this.modelInventory = readModelInventory(this.#env, providerId);
    const legacyProvider = this.#env['LLM_PROVIDER'] === providerId;
    this.apiKey =
      this.#env[providerEnvKey(providerId, 'API_KEY')] ??
      (legacyProvider ? this.#env['API_KEY'] : undefined) ??
      '';
    this.modelId =
      this.#env[providerEnvKey(providerId, 'MODEL_NAME')] ??
      (legacyProvider ? this.#env['MODEL_NAME'] : undefined) ??
      preset?.defaultModel ??
      '';
    this.baseUrl =
      this.#env[providerEnvKey(providerId, 'BASE_URL')] ??
      (legacyProvider ? this.#env['API_BASE_URL'] : undefined) ??
      preset?.defaultBaseUrl ??
      '';
    this.wireApi = resolveWireApi(
      providerId,
      this.#env[providerEnvKey(providerId, 'WIRE_API')] ??
        (legacyProvider ? this.#env['WIRE_API'] : undefined) ??
        '',
    );
    this.standaloneWebSearch = providerId === 'deepseek' && this.#env.DEEPSEEK_STANDALONE_WEB_SEARCH !== 'false';
    this.#savedProviderSettings = this.#snapshot();
  }

  #requiredTheme(): ThemeRuntime {
    if (!this.#theme) throw new Error('设置 Store 尚未绑定主题服务');
    return this.#theme;
  }
}

export const settings = new SettingsStore();

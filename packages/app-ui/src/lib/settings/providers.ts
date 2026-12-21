import {
  BuildFeature,
  isFeatureEnabled,
  type EnabledFeatures,
} from '../developmentFeatures';
import type { CatalogAdapter } from './providerCatalog';
import { CHATGPT_PROVIDER_ENABLED } from './providerAvailability';

/** Web 的提供商展示、连接表单默认值及功能可见性；保存合法性由 Rust 宿主校验。 */
/**
 * 调用模型时走哪套 HTTP 接口规范，目前只支持这两种。
 * 接口规范本身带提供商归属，所以展示名要连提供商一起写全，不靠额外说明解释。
 */
export type WireApi = 'responses' | 'messages';

export const WIRE_API_LABELS: Record<WireApi, string> = {
  responses: 'OpenAI Responses',
  messages: 'Anthropic Messages',
};

export type RegisteredModel = {
  id: string;
  name: string;
};

/**
 * 模型目录来源必须显式声明，不能再用空数组同时表示宿主目录和用户手填目录。
 */
export type ModelCatalogSource =
  | { type: 'host' }
  | { type: 'remote'; adapter: CatalogAdapter; baseUrl?: string }
  | { type: 'registered'; models: RegisteredModel[] };

export type ApiProviderId = 'openai-api' | 'deepseek' | 'opencode-go' | 'anthropic' | 'custom';

export type ModelProvider = {
  name: string;
  defaultModel: string;
  modelCatalog: ModelCatalogSource;
  defaultBaseUrl: string;
  fixedBaseUrl?: true;
  /** 该提供商可用的接口规范，第一项是默认值。只有一项时说明没得选。 */
  wireApiOptions: WireApi[];
} & ({ id: 'openai'; auth: 'account' } | { id: ApiProviderId; auth: 'api' });

export const MODEL_PROVIDERS: ModelProvider[] = [
  {
    id: 'openai',
    name: 'ChatGPT',
    defaultModel: 'gpt-4o',
    modelCatalog: { type: 'host' },
    defaultBaseUrl: 'https://api.openai.com/v1',
    wireApiOptions: ['responses'],
    auth: 'account',
  },
  {
    id: 'openai-api',
    auth: 'api',
    name: 'OpenAI API',
    defaultModel: '',
    modelCatalog: { type: 'remote', adapter: 'openaiCompatible' },
    defaultBaseUrl: 'https://api.openai.com/v1',
    wireApiOptions: ['responses'],
  },
  {
    id: 'deepseek',
    auth: 'api',
    name: 'DeepSeek',
    defaultModel: '',
    modelCatalog: { type: 'remote', adapter: 'deepseek' },
    defaultBaseUrl: 'https://api.deepseek.com',
    wireApiOptions: ['responses', 'messages'],
  },
  {
    id: 'opencode-go',
    auth: 'api',
    name: 'OpenCode Go',
    defaultModel: '',
    modelCatalog: {
      type: 'remote',
      adapter: 'opencodeGo',
      baseUrl: 'https://opencode.ai/inference/go/v1',
    },
    defaultBaseUrl: 'https://opencode.ai/inference/go/openai/v1',
    fixedBaseUrl: true,
    wireApiOptions: ['responses'],
  },
  {
    id: 'anthropic',
    auth: 'api',
    name: 'Anthropic',
    defaultModel: 'claude-3-5-sonnet-20240620',
    modelCatalog: {
      type: 'registered',
      models: [{ id: 'claude-3-5-sonnet-20240620', name: 'Claude 3.5 Sonnet' }],
    },
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    wireApiOptions: ['messages'],
  },
  {
    id: 'custom',
    auth: 'api',
    name: 'Custom',
    defaultModel: '',
    modelCatalog: { type: 'remote', adapter: 'openaiCompatible' },
    defaultBaseUrl: '',
    wireApiOptions: ['responses', 'messages'],
  },
];

export function findModelProvider(id: string): ModelProvider | undefined {
  return MODEL_PROVIDERS.find((provider) => provider.id === id);
}

export function isModelWireApiAvailable(api: WireApi, features?: EnabledFeatures): boolean {
  return api === 'responses' || isFeatureEnabled(BuildFeature.AnthropicMessages, features);
}

export function availableModelWireApis(
  provider: ModelProvider,
  features?: EnabledFeatures,
): WireApi[] {
  return provider.wireApiOptions.filter((api) => isModelWireApiAvailable(api, features));
}

export function isModelProviderConfigurable(
  provider: ModelProvider,
  features?: EnabledFeatures,
): boolean {
  return provider.auth === 'account'
    ? CHATGPT_PROVIDER_ENABLED
    : availableModelWireApis(provider, features).length > 0;
}

/** 把任意来源的值收敛到该提供商实际支持的接口规范上。 */
export function resolveWireApi(providerId: string, value: string): WireApi {
  const options = findModelProvider(providerId)?.wireApiOptions ?? ['responses'];
  return options.find((option) => option === value) ?? options[0];
}

/** 持久化键只接受稳定的 ASCII 片段，避免提供商 ID 直接进入环境变量名。 */
export function providerEnvPrefix(providerId: string): string {
  return providerId.replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase();
}

export function providerEnvKey(
  providerId: string,
  field: 'API_KEY' | 'MODEL_NAME' | 'BASE_URL' | 'WIRE_API' | 'MODEL_LIST',
): string {
  return `${providerEnvPrefix(providerId)}_${field}`;
}

export function configuredModelWireApi(
  provider: ModelProvider,
  env: Record<string, string>,
): WireApi {
  return resolveWireApi(
    provider.id,
    env[providerEnvKey(provider.id, 'WIRE_API')] ??
      (env.LLM_PROVIDER === provider.id ? env.WIRE_API : undefined) ??
      provider.wireApiOptions[0],
  );
}

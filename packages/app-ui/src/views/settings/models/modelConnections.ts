import type { EnabledFeatures } from '$lib/developmentFeatures';
import {
  MODEL_PROVIDERS,
  findModelProvider,
  isModelProviderConfigurable,
  type ApiProviderId,
} from '$lib/settings/providers';
import * as m from '$lib/paraglide/messages.js';

/** 接入项先确定认证方式，避免同一详情同时承载账号和 API 表单。 */
export type ModelConnection =
  | { type: 'account'; providerId: 'openai'; title: () => string }
  | { type: 'api'; providerId: ApiProviderId; title: () => string };

export const MODEL_CONNECTIONS: ModelConnection[] = MODEL_PROVIDERS.map((provider) =>
  provider.id === 'openai'
    ? { type: 'account', providerId: 'openai', title: () => m.settings_models_chatgpt() }
    : {
        type: 'api',
        providerId: provider.id,
        title: () =>
          provider.id === 'custom'
            ? m.settings_models_custom_provider()
            : provider.id === 'openai-api' || provider.id === 'opencode-go'
              ? provider.name
              : `${provider.name} API`,
      },
);

export function findModelConnection(providerId: string): ModelConnection {
  const entry = MODEL_CONNECTIONS.find((item) => item.providerId === providerId);
  if (!entry) throw new Error(`未知模型连接：${providerId}`);
  return entry;
}

export function visibleModelConnections(features?: EnabledFeatures): ModelConnection[] {
  return MODEL_CONNECTIONS.filter(({ providerId }) => {
    const provider = findModelProvider(providerId);
    return provider !== undefined && isModelProviderConfigurable(provider, features);
  });
}

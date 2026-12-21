import type { ProviderCatalogModel } from './providerCatalog';
import { readModelInventory, inventoryRows } from './modelInventory';
import type { EnabledFeatures } from '../developmentFeatures';
import {
  MODEL_PROVIDERS,
  configuredModelWireApi,
  isModelProviderConfigurable,
  isModelWireApiAvailable,
  providerEnvKey,
  type ModelProvider,
  type RegisteredModel,
} from './providers';

export type ProviderModelChoice = {
  providerId: string;
  providerName: string;
  id: string;
  model: string;
  displayName: string;
  /** 只有明确目录返回的模型带能力信息；手填模型不猜测能力。 */
  catalogModel: ProviderCatalogModel | null;
};

export type ProviderModelGroup = {
  providerId: string;
  providerName: string;
  models: ProviderModelChoice[];
};

type BuildProviderModelGroupsOptions = {
  selectedProviderId: string;
  selectedModelId: string | null;
  catalogs: ReadonlyMap<string, ProviderCatalogModel[]>;
  env: Record<string, string>;
  features?: EnabledFeatures;
};

/**
 * 目录结果补充服务模型和能力；已配置及当前模型不依赖目录是否就绪。
 * 未配置密钥的非当前提供商不进入选择器，避免展示无法运行的选项。
 */
export function buildProviderModelGroups({
  selectedProviderId,
  selectedModelId,
  catalogs,
  env,
  features,
}: BuildProviderModelGroupsOptions): ProviderModelGroup[] {
  return MODEL_PROVIDERS.flatMap((provider) => {
    if (!isModelProviderConfigurable(provider, features)) return [];
    if (!isModelWireApiAvailable(configuredModelWireApi(provider, env), features)) return [];
    if (!isProviderAvailable(provider, selectedProviderId, catalogs, env)) return [];

    const base = providerModels(provider, catalogs.get(provider.id), env);
    const inventory = readModelInventory(env, provider.id);
    const configuredId = env[providerEnvKey(provider.id, 'MODEL_NAME')] ?? '';
    // 选择器只显示一条，服务目录优先；手动记录仍留在设置。
    const rows = inventoryRows(
      base.map((model) => ({ id: model.model, name: model.displayName })),
      inventory,
      configuredId,
    );
    const models = rows.map(
      (row) =>
        (row.source === 'catalog' && base.find((model) => model.model === row.id)) || {
          providerId: provider.id,
          providerName: provider.name,
          id: `${provider.id}:${row.id}`,
          model: row.id,
          displayName: row.name,
          catalogModel: null,
        },
    );
    const withCurrent =
      provider.id === selectedProviderId &&
      selectedModelId &&
      provider.modelCatalog.type !== 'registered'
        ? includeCurrentModel(provider, models, selectedModelId)
        : models;
    if (withCurrent.length === 0) return [];

    return [
      {
        providerId: provider.id,
        providerName: provider.name,
        models: withCurrent,
      },
    ];
  });
}

function providerModels(
  provider: ModelProvider,
  hostCatalog: ProviderCatalogModel[] | undefined,
  env: Record<string, string>,
): ProviderModelChoice[] {
  switch (provider.modelCatalog.type) {
    case 'host':
      return (hostCatalog ?? []).map((model) => fromCatalogModel(provider, model));
    case 'remote': {
      const models = (hostCatalog ?? []).map((model) => fromCatalogModel(provider, model));
      return models;
    }
    case 'registered':
      return configuredModels(provider, provider.modelCatalog.models, env);
  }
}

function isProviderAvailable(
  provider: ModelProvider,
  selectedProviderId: string,
  catalogs: ReadonlyMap<string, ProviderCatalogModel[]>,
  env: Record<string, string>,
) {
  const hasHostCatalog = provider.modelCatalog.type === 'host' && catalogs.has(provider.id);
  if (provider.auth === 'account' || provider.id === selectedProviderId || hasHostCatalog)
    return true;
  // 自定义本地接口可不要求密钥；只接受用户明确保存的地址和模型。
  if (provider.id === 'custom') {
    return Boolean(env[providerEnvKey(provider.id, 'BASE_URL')]?.trim());
  }
  return Boolean(env[providerEnvKey(provider.id, 'API_KEY')]?.trim());
}

function configuredModels(
  provider: ModelProvider,
  definitions: RegisteredModel[],
  env: Record<string, string>,
): ProviderModelChoice[] {
  const legacyProvider = env.LLM_PROVIDER === provider.id;
  const configuredModel =
    env[providerEnvKey(provider.id, 'MODEL_NAME')] ?? (legacyProvider ? env.MODEL_NAME : undefined);
  const defaults =
    definitions.length > 0
      ? definitions
      : configuredModel
        ? [{ id: configuredModel, name: configuredModel }]
        : provider.defaultModel
          ? [{ id: provider.defaultModel, name: provider.defaultModel }]
          : [];
  const completeDefinitions =
    configuredModel && !defaults.some((model) => model.id === configuredModel)
      ? [...defaults, { id: configuredModel, name: configuredModel }]
      : defaults;

  return completeDefinitions.map((model) => ({
    providerId: provider.id,
    providerName: provider.name,
    id: `${provider.id}:${model.id}`,
    model: model.id,
    displayName: model.name,
    catalogModel: null,
  }));
}

function fromCatalogModel(
  provider: ModelProvider,
  model: ProviderCatalogModel,
): ProviderModelChoice {
  return {
    providerId: provider.id,
    providerName: provider.name,
    id: `${provider.id}:${model.id}`,
    model: model.model,
    displayName: model.displayName,
    catalogModel: model,
  };
}

function includeCurrentModel(
  provider: ModelProvider,
  models: ProviderModelChoice[],
  currentModelId: string,
) {
  if (models.some((model) => model.model === currentModelId || model.id === currentModelId)) {
    return models;
  }
  return [
    ...models,
    {
      providerId: provider.id,
      providerName: provider.name,
      id: `${provider.id}:${currentModelId}`,
      model: currentModelId,
      displayName: currentModelId,
      catalogModel: null,
    },
  ];
}

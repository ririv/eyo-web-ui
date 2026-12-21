import { describe, expect, it } from 'vitest';
import { BuildFeature } from '../buildFeatures';
import type { ProviderCatalogModel } from './providerCatalog';
import { buildProviderModelGroups } from './modelCatalog';
import { availableModelWireApis, configuredModelWireApi, findModelProvider } from './providers';

const openAiModel = {
  id: 'gpt-test',
  model: 'gpt-test',
  displayName: 'GPT Test',
  isDefault: true,
} as ProviderCatalogModel;

describe('buildProviderModelGroups', () => {
  it('旧排除记录不隐藏服务模型，同 ID 时只显示服务条目', () => {
    const groups = buildProviderModelGroups({
      selectedProviderId: 'deepseek',
      selectedModelId: 'test-id',
      catalogs: new Map([['deepseek', [{ ...openAiModel, id: 'test-id', model: 'test-id' }]]]),
      env: {
        DEEPSEEK_API_KEY: 'test',
        DEEPSEEK_MODEL_LIST: JSON.stringify({
          manual: [{ id: 'test-id', name: '手动模型' }],
          excluded: ['test-id'],
          order: [],
        }),
      },
    });
    const deepseek = groups.find((group) => group.providerId === 'deepseek');
    expect(deepseek?.models).toMatchObject([
      { model: 'test-id', displayName: openAiModel.displayName, catalogModel: { model: 'test-id' } },
    ]);
  });

  it('只启用远端 Codex 时仍展示 ChatGPT，不展示 Messages 模型，也不改写连接配置', () => {
    const env = {
      OPENAI_API_API_KEY: 'openai-key',
      OPENAI_API_MODEL_NAME: 'api-model',
      ANTHROPIC_API_KEY: 'anthropic-key',
      DEEPSEEK_API_KEY: 'deepseek-key',
      DEEPSEEK_WIRE_API: 'messages',
      CUSTOM_BASE_URL: 'http://localhost:8080',
      CUSTOM_MODEL_NAME: 'local-model',
      CUSTOM_WIRE_API: 'responses',
    };
    const groups = buildProviderModelGroups({
      selectedProviderId: 'deepseek',
      selectedModelId: 'deepseek-v4-flash',
      catalogs: new Map([['openai', [openAiModel]]]),
      env,
      features: [BuildFeature.RemoteCodexSsh],
    });

    expect(groups.map((group) => group.providerId)).toEqual(['openai', 'openai-api', 'custom']);
    expect(configuredModelWireApi(findModelProvider('deepseek')!, env)).toBe('messages');
    for (const id of ['deepseek', 'custom']) {
      const provider = findModelProvider(id)!;
      expect(availableModelWireApis(provider, [])).toEqual(['responses']);
      expect(availableModelWireApis(provider, [BuildFeature.AnthropicMessages])).toEqual([
        'responses',
        'messages',
      ]);
    }
  });

  it('ChatGPT 账号目录和 OpenAI API 模型使用独立提供商与密钥', () => {
    const groups = buildProviderModelGroups({
      selectedProviderId: 'openai',
      selectedModelId: 'gpt-test',
      catalogs: new Map([['openai', [openAiModel]]]),
      env: { OPENAI_API_API_KEY: 'api-test', OPENAI_API_MODEL_NAME: 'api-model' },
    });
    expect(groups.map((group) => group.providerId)).toEqual(['openai', 'openai-api']);
    expect(groups[1].models.map((model) => model.model)).toEqual(['api-model']);
  });

  it('显式保存的无密钥自定义接口也进入模型选择器', () => {
    const groups = buildProviderModelGroups({
      selectedProviderId: 'openai',
      selectedModelId: null,
      catalogs: new Map(),
      env: { CUSTOM_BASE_URL: 'http://localhost:8080', CUSTOM_MODEL_NAME: 'local-model' },
    });
    expect(groups.map((group) => group.providerId)).toEqual(['custom']);
  });
  it('只展示当前目录和已经配置密钥的提供商', () => {
    const groups = buildProviderModelGroups({
      selectedProviderId: 'openai',
      selectedModelId: 'gpt-test',
      catalogs: new Map([
        ['openai', [openAiModel]],
        [
          'deepseek',
          [{ ...openAiModel, id: 'fresh-ds', model: 'fresh-ds', displayName: 'Fresh DS' }],
        ],
      ]),
      env: { DEEPSEEK_API_KEY: 'secret' },
    });

    expect(groups.map((group) => group.providerId)).toEqual(['openai', 'deepseek']);
    expect(groups[0].models[0].displayName).toBe('GPT Test');
    expect(groups[0].models.map((model) => model.model)).toEqual(['gpt-test']);
    expect(groups[1].models.map((model) => model.model)).toEqual(['fresh-ds']);
  });

  it('静态注册目录不接收未明确配置的当前模型', () => {
    const groups = buildProviderModelGroups({
      selectedProviderId: 'anthropic',
      selectedModelId: 'private-model',
      features: [BuildFeature.AnthropicMessages],
      catalogs: new Map([['openai', [openAiModel]]]),
      env: {},
    });

    expect(groups.find((group) => group.providerId === 'anthropic')?.models).not.toContainEqual(
      expect.objectContaining({ model: 'private-model' }),
    );
  });

  it('第三方目录不借用账号目录，保留当前模型时能力仍未知', () => {
    const groups = buildProviderModelGroups({
      selectedProviderId: 'deepseek',
      selectedModelId: 'deepseek-catalog-test',
      catalogs: new Map([
        ['openai', [openAiModel]],
        ['deepseek', []],
      ]),
      env: { DEEPSEEK_API_KEY: 'secret' },
    });

    expect(groups.find((group) => group.providerId === 'openai')?.models[0].model).toBe('gpt-test');
    const deepSeekModels = groups.find((group) => group.providerId === 'deepseek')?.models ?? [];
    expect(deepSeekModels.map((model) => model.model)).toEqual(['deepseek-catalog-test']);
    expect(deepSeekModels.every((model) => model.catalogModel === null)).toBe(true);
  });

  it('已配置的 Messages 提供商可以跨提供商选择', () => {
    const groups = buildProviderModelGroups({
      selectedProviderId: 'deepseek',
      selectedModelId: 'deepseek-v4-flash',
      features: [BuildFeature.AnthropicMessages],
      catalogs: new Map([['openai', [openAiModel]]]),
      env: {
        ANTHROPIC_API_KEY: 'secret',
        ANTHROPIC_WIRE_API: 'messages',
      },
    });

    expect(groups.find((group) => group.providerId === 'anthropic')?.models).toEqual([
      {
        providerId: 'anthropic',
        providerName: 'Anthropic',
        id: 'anthropic:claude-3-5-sonnet-20240620',
        model: 'claude-3-5-sonnet-20240620',
        displayName: 'Claude 3.5 Sonnet',
        catalogModel: null,
      },
    ]);
  });
});

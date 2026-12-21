import type { AppServerModel } from '@ririv/codex-api';
import type { ProviderCatalogModel } from '../../../settings/providerCatalog';
import { createAdditionalMockChatGptModels } from './additionalChatGptModels';

export const MOCK_MINIMAX_REASONING = {
  threadId: 'mock-minimax-reasoning',
  model: 'minimax-m3',
  modelProvider: 'opencode-go',
  displayName: 'MiniMax M3',
} as const;

// OpenCode Go 的目录没有声明默认档位，不能借用同名 DeepSeek 模型的默认值。
export function mockOpenCodeGoCatalog(): ProviderCatalogModel[] {
  const levels = (efforts: string[]): ProviderCatalogModel['reasoning'] => ({
    type: 'supported',
    options: efforts.map((reasoningEffort) => ({ reasoningEffort, description: '' })),
    defaultEffort: null,
    inputAliases: {},
  });
  return [
    {
      id: 'deepseek-v4.1-flash',
      displayName: 'DeepSeek V4.1 Flash',
      reasoning: levels(['low', 'high', 'max']),
      inputModalities: ['text', 'image'],
    },
    {
      id: 'deepseek-v4-pro',
      displayName: 'DeepSeek V4 Pro',
      reasoning: levels(['high', 'max']),
      inputModalities: ['text'],
    },
    {
      id: 'qwen3.7-plus',
      displayName: 'Qwen3.7 Plus',
      reasoning: { type: 'toggle', offEffort: 'none' } as const,
      inputModalities: ['text'],
    },
    {
      id: 'claude-haiku-5-5',
      displayName: 'Claude Haiku 5.5',
      reasoning: levels(['none', 'low', 'medium', 'high', 'xhigh', 'max']),
      inputModalities: ['text', 'image'],
    },
    {
      id: MOCK_MINIMAX_REASONING.model,
      displayName: MOCK_MINIMAX_REASONING.displayName,
      reasoning: { type: 'toggle', offEffort: 'none' } as const,
      inputModalities: ['text'],
    },
  ].map(({ id, displayName, reasoning, inputModalities }) => ({
    id,
    model: id,
    displayName,
    description: '',
    reasoning,
    serviceTiers: [],
    defaultServiceTier: null,
    isDefault: false,
    contextWindow: null,
    maxOutputTokens: null,
    inputModalities,
    outputModalities: ['text'],
  }));
}

export function mockModelList(providerId: string) {
  if (providerId === 'deepseek') {
    const models: AppServerModel[] = ['deepseek-flash', 'deepseek-v4-pro'].map((model, index) => ({
      id: model,
      model,
      upgrade: null,
      upgradeInfo: null,
      availabilityNux: null,
      displayName: index === 0 ? 'DeepSeek Flash' : 'DeepSeek V4 Pro',
      description: 'DeepSeek Responses API 模型。',
      modelSpecialty: null,
      hidden: false,
      supportedReasoningEfforts: [
        { reasoningEffort: 'none', description: '关闭思考。' },
        { reasoningEffort: 'low', description: '较快响应。' },
        { reasoningEffort: 'high', description: '深入推理。' },
        { reasoningEffort: 'max', description: '最高推理强度。' },
      ],
      defaultReasoningEffort: 'high',
      inputModalities: ['text'],
      supportsPersonality: false,
      availableAccessPrograms: { cyber: [], daybreakAvailability: 'default' },
      multiAgentVersion: 'disabled',
      additionalSpeedTiers: [],
      serviceTiers: [],
      defaultServiceTier: null,
      isDefault: index === 0,
    }));
    return { data: models, nextCursor: null };
  }
  const models: AppServerModel[] = [
    {
      id: 'gpt-5.2',
      model: 'gpt-5.2',
      upgrade: null,
      upgradeInfo: null,
      availabilityNux: null,
      displayName: 'GPT-5.2',
      description: '适合复杂编码、深度推理和长任务。',
      modelSpecialty: null,
      hidden: false,
      supportedReasoningEfforts: [
        { reasoningEffort: 'low', description: '更快响应，适合轻量任务。' },
        { reasoningEffort: 'medium', description: '速度和推理深度的平衡。' },
        { reasoningEffort: 'high', description: '更深入的推理，适合复杂问题。' },
        { reasoningEffort: 'xhigh', description: '最高推理强度，适合特别复杂的任务。' },
      ],
      defaultReasoningEffort: 'medium',
      inputModalities: ['text', 'image'],
      supportsPersonality: false,
      availableAccessPrograms: { cyber: [], daybreakAvailability: 'default' },
      multiAgentVersion: 'v1',
      additionalSpeedTiers: [],
      serviceTiers: [{ id: 'priority', name: 'Fast', description: 'Priority processing.' }],
      defaultServiceTier: 'priority',
      isDefault: true,
    },
    {
      id: 'gpt-5.4-mini',
      model: 'gpt-5.4-mini',
      upgrade: null,
      upgradeInfo: null,
      availabilityNux: null,
      displayName: 'GPT-5.4 Mini',
      description: '更轻量，适合快速处理日常任务。',
      modelSpecialty: null,
      hidden: false,
      supportedReasoningEfforts: [
        { reasoningEffort: 'minimal', description: '最低推理开销。' },
        { reasoningEffort: 'low', description: '快速响应。' },
        { reasoningEffort: 'medium', description: '默认平衡档。' },
      ],
      defaultReasoningEffort: 'medium',
      inputModalities: ['text', 'image'],
      supportsPersonality: false,
      availableAccessPrograms: { cyber: [], daybreakAvailability: 'default' },
      multiAgentVersion: 'disabled',
      additionalSpeedTiers: [],
      serviceTiers: [{ id: 'priority', name: 'Fast', description: 'Priority processing.' }],
      defaultServiceTier: 'priority',
      isDefault: false,
    },
    {
      id: 'gpt-5.3-codex',
      model: 'gpt-5.3-codex',
      upgrade: null,
      upgradeInfo: null,
      availabilityNux: null,
      displayName: 'GPT-5.3 Codex',
      description: '面向代码修改和仓库理解优化。',
      modelSpecialty: null,
      hidden: false,
      supportedReasoningEfforts: [
        { reasoningEffort: 'medium', description: '默认编码推理强度。' },
        { reasoningEffort: 'high', description: '更充分分析代码上下文。' },
      ],
      defaultReasoningEffort: 'medium',
      inputModalities: ['text'],
      supportsPersonality: false,
      availableAccessPrograms: { cyber: [], daybreakAvailability: 'default' },
      multiAgentVersion: 'v1',
      additionalSpeedTiers: [],
      serviceTiers: [],
      defaultServiceTier: null,
      isDefault: false,
    },
    ...createAdditionalMockChatGptModels(),
  ];
  return { data: models, nextCursor: null };
}

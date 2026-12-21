import type { AppServerModel } from '@ririv/codex-api';

const standardEfforts = ['low', 'medium', 'high', 'xhigh'];
const maxEfforts = [...standardEfforts, 'max'];
const ultraEfforts = [...maxEfforts, 'ultra'];

/** 只用于拉长 Mock 模型菜单，不是实际账号可用模型或能力清单。 */
export function createAdditionalMockChatGptModels(): AppServerModel[] {
  const fixtures = [
    ['gpt-5.5', 'GPT-5.5', 'medium', standardEfforts],
    ['gpt-5.6-sol', 'GPT-5.6-Sol', 'low', ultraEfforts],
    ['gpt-5.6-terra', 'GPT-5.6-Terra', 'medium', ultraEfforts],
    ['gpt-5.6-luna', 'GPT-5.6-Luna', 'medium', maxEfforts],
    ['gpt-6-sol', 'GPT-6-Sol', 'medium', ultraEfforts],
    ['gpt-6-astra', 'GPT-6-Astra', 'low', ultraEfforts],
    ['gpt-6.1-sol', 'GPT-6.1-Sol', 'low', ultraEfforts],
    ['gpt-6.1-terra', 'GPT-6.1 Terra', 'low', ultraEfforts],
  ] as const;
  return fixtures.map(([model, displayName, defaultReasoningEffort, efforts]) => ({
    id: model,
    model,
    displayName,
    description: '用于验证长模型列表与档位切换的 Mock 模型。',
    upgrade: null,
    upgradeInfo: null,
    availabilityNux: null,
    modelSpecialty: null,
    hidden: false,
    supportedReasoningEfforts: efforts.map((reasoningEffort) => ({
      reasoningEffort,
      description: '',
    })),
    defaultReasoningEffort,
    inputModalities: ['text'],
    supportsPersonality: false,
    availableAccessPrograms: { cyber: [], daybreakAvailability: 'default' },
    multiAgentVersion: 'disabled',
    additionalSpeedTiers: [],
    serviceTiers: [],
    defaultServiceTier: null,
    isDefault: false,
  }));
}

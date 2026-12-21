import { expect, it, vi } from 'vitest';
import { EXPERIMENTAL_FEATURES } from '../buildFeatures';
import { visibleModelConnections } from '../../views/settings/models/modelConnections';
import { formatAppRoute, parseAppRoute, visibleAppRoute } from '../navigation/appRoute';
import { buildProviderModelGroups } from './modelCatalog';
import type { ProviderCatalogModel } from './providerCatalog';
import { providerCatalogTarget } from './providerModelCatalogs';
import { findModelProvider } from './providers';

vi.mock('./providerAvailability', () => ({ CHATGPT_PROVIDER_ENABLED: false }));

it('启用所有实验性功能也不能覆盖 ChatGPT 独立开关，OpenAI API 仍可用', () => {
  const features = EXPERIMENTAL_FEATURES;
  const route = parseAppRoute('#/settings/model-provider/openai');
  expect(formatAppRoute(visibleAppRoute(route, features))).toBe('#/settings/models');
  expect(providerCatalogTarget(findModelProvider('openai')!, {}, features)).toBeNull();

  const connectionIds = visibleModelConnections(features).map(({ providerId }) => providerId);
  expect(connectionIds).not.toContain('openai');
  expect(connectionIds).toContain('openai-api');

  const hostModel = {
    id: 'gpt-test',
    model: 'gpt-test',
    displayName: 'GPT Test',
    isDefault: true,
  } as ProviderCatalogModel;
  const groups = buildProviderModelGroups({
    selectedProviderId: 'openai',
    selectedModelId: 'gpt-test',
    catalogs: new Map([['openai', [hostModel]]]),
    env: { OPENAI_API_API_KEY: 'api-test', OPENAI_API_MODEL_NAME: 'api-model' },
    features,
  });
  expect(groups.map(({ providerId }) => providerId)).toEqual(['openai-api']);
});

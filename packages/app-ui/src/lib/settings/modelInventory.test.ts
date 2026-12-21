import { expect, it } from 'vitest';
import { BuildFeature } from '../buildFeatures';
import { inventoryRows, readModelInventory } from './modelInventory';
import { moveListItem } from './moveListItem';
import { buildProviderModelGroups } from './modelCatalog';

it('首次没有清单配置时为空，损坏的持久化数据明确报错', () => {
  expect(readModelInventory({}, 'deepseek')).toEqual({ manual: [], excluded: [], order: [] });
  expect(() => readModelInventory({ DEEPSEEK_MODEL_LIST: 'broken' }, 'deepseek')).toThrow();
});

it('服务模型由目录管理，旧排除记录不再隐藏它', () => {
  expect(
    inventoryRows(
      [{ id: 'a', name: 'Service A' }],
      {
        manual: [
          { id: 'b', name: 'Manual B' },
          { id: 'c', name: 'Manual C' },
        ],
        excluded: ['a'],
        order: [],
      },
      'old',
    ),
  ).toEqual([
    { id: 'a', name: 'Service A', source: 'catalog' },
    { id: 'b', name: 'Manual B', source: 'manual' },
    { id: 'c', name: 'Manual C', source: 'manual' },
    { id: 'old', name: 'old', source: 'configured' },
  ]);
});

it('聊天选择器消费已保存的手动清单，并保留已配置模型', () => {
  const groups = buildProviderModelGroups({
    selectedProviderId: 'deepseek',
    selectedModelId: 'old',
    catalogs: new Map(),
    env: {
      DEEPSEEK_API_KEY: 'test',
      DEEPSEEK_MODEL_NAME: 'old',
      DEEPSEEK_MODEL_LIST: JSON.stringify({
        manual: [{ id: 'custom', name: 'Custom Name' }],
        excluded: ['old'],
        order: [],
      }),
    },
  });
  expect(groups[0].models).toMatchObject([
    { model: 'custom', displayName: 'Custom Name' },
    { model: 'old', catalogModel: null },
  ]);
});

it('切换会话后静态目录也不受旧排除记录影响', () => {
  const env = {
    ANTHROPIC_API_KEY: 'test',
    ANTHROPIC_MODEL_LIST: JSON.stringify({
      manual: [],
      excluded: ['claude-3-5-sonnet-20240620'],
      order: [],
    }),
  };
  const groups = buildProviderModelGroups({
    selectedProviderId: 'anthropic',
    selectedModelId: 'claude-3-5-sonnet-20240620',
    features: [BuildFeature.AnthropicMessages],
    catalogs: new Map(),
    env,
  });
  expect(groups.find((group) => group.providerId === 'anthropic')?.models).toMatchObject([
    { model: 'claude-3-5-sonnet-20240620' },
  ]);
  expect(
    buildProviderModelGroups({
      selectedProviderId: 'openai',
      selectedModelId: null,
      features: [BuildFeature.AnthropicMessages],
      catalogs: new Map(),
      env,
    }).find((group) => group.providerId === 'anthropic')?.models,
  ).toMatchObject([{ model: 'claude-3-5-sonnet-20240620' }]);
});

it('服务模型和手动模型共用持久化顺序，目录新增模型追加在后', () => {
  const order = moveListItem(['a', 'b', 'c'], 'c', 'a');
  expect(order).toEqual(['c', 'a', 'b']);
  const env = {
    DEEPSEEK_API_KEY: 'test',
    DEEPSEEK_MODEL_LIST: JSON.stringify({
      manual: [{ id: 'c', name: 'C' }],
      excluded: [],
      order,
    }),
  };
  const inventory = readModelInventory(env, 'deepseek');
  const catalog = ['a', 'b', 'new'].map((id) => ({ id, name: id }));
  expect(inventoryRows(catalog, inventory).map((row) => row.id)).toEqual(['c', 'a', 'b', 'new']);
  const groups = buildProviderModelGroups({
    selectedProviderId: 'deepseek',
    selectedModelId: 'a',
    env,
    catalogs: new Map([
      [
        'deepseek',
        catalog.map((row) => ({
          id: row.id,
          model: row.id,
          displayName: row.name,
          isDefault: false,
          reasoning: { type: 'unknown' as const },
          description: '',
          serviceTiers: [],
          defaultServiceTier: null,
          contextWindow: null,
          maxOutputTokens: null,
          inputModalities: null,
          outputModalities: null,
        })),
      ],
    ]),
  });
  expect(groups[0].models.map((row) => row.model)).toEqual(['c', 'a', 'b', 'new']);
  expect(moveListItem(order, 'c', 'b')).toEqual(['a', 'b', 'c']);
});

import type { RegisteredModel } from './providers';
import { providerEnvKey } from './providers';

export type ModelInventory = { manual: RegisteredModel[]; excluded: string[]; order: string[] };
export type InventoryRow = RegisteredModel &
  ({ source: 'catalog' } | { source: 'manual' } | { source: 'configured' });
export type UserModelRow = Exclude<InventoryRow, { source: 'catalog' }>;

export type InventoryRowGroup = RegisteredModel & {
  primary: InventoryRow;
  duplicateManual: InventoryRow | null;
};

export function readModelInventory(
  env: Record<string, string>,
  providerId: string,
): ModelInventory {
  const raw = env[providerEnvKey(providerId, 'MODEL_LIST')];
  if (raw === undefined) return { manual: [], excluded: [], order: [] };
  const value = JSON.parse(raw);
  if (
    !value ||
    !Array.isArray(value.manual) ||
    !Array.isArray(value.excluded) ||
    !Array.isArray(value.order)
  )
    throw new Error('模型列表配置无效');
  const ids = new Set<string>();
  for (const model of value.manual) {
    if (
      typeof model?.id !== 'string' ||
      !model.id.trim() ||
      typeof model.name !== 'string' ||
      !model.name.trim() ||
      ids.has(model.id)
    )
      throw new Error('手动模型配置无效');
    ids.add(model.id);
  }
  if (
    [value.excluded, value.order].some(
      (ids) =>
        ids.some((id: unknown) => typeof id !== 'string' || !id.trim()) ||
        new Set(ids).size !== ids.length,
    )
  )
    throw new Error('模型排序或移除配置无效');
  return { manual: value.manual, excluded: value.excluded, order: value.order };
}

/** 服务条目由目录管理；配置里的旧排除项不再过滤服务结果。 */
export function inventoryRows(
  catalog: RegisteredModel[],
  inventory: ModelInventory,
  configured = '',
): InventoryRow[] {
  const rows: InventoryRow[] = catalog.map((model) => ({ ...model, source: 'catalog' }));
  for (const model of inventory.manual)
    if (!rows.some((row) => row.id === model.id)) rows.push({ ...model, source: 'manual' });
  if (configured && !rows.some((row) => row.id === configured))
    rows.push({ id: configured, name: configured, source: 'configured' });
  const positions = new Map(inventory.order.map((id, index) => [id, index]));
  return rows.sort(
    (a, b) =>
      (positions.get(a.id) ?? inventory.order.length) -
      (positions.get(b.id) ?? inventory.order.length),
  );
}

/** 同 ID 的两个来源各自展示，排序仍只记录一次模型 ID。 */
export function inventoryRowGroups(
  catalog: RegisteredModel[],
  inventory: ModelInventory,
  configured = '',
): InventoryRowGroup[] {
  const manual = new Map(inventory.manual.map((model) => [model.id, model]));
  return inventoryRows(catalog, inventory, configured).map((primary) => {
    const duplicate = primary.source === 'catalog' ? manual.get(primary.id) : undefined;
    return {
      id: primary.id,
      name: primary.name,
      primary,
      duplicateManual: duplicate ? { ...duplicate, source: 'manual' } : null,
    };
  });
}

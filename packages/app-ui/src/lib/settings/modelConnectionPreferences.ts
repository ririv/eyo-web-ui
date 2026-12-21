import { MODEL_PROVIDERS } from './providers';

export type ModelConnectionPreferences = Readonly<{
  order: readonly string[];
  disabled: readonly string[];
}>;

export const DEFAULT_MODEL_CONNECTION_PREFERENCES: ModelConnectionPreferences = {
  order: [],
  disabled: [],
};

const providerOrder = MODEL_PROVIDERS.map(({ id }) => id);
const providerIds = new Set<string>(providerOrder);

function isProviderIdList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every((id) => typeof id === 'string' && providerIds.has(id)) &&
    new Set(value).size === value.length
  );
}

export function readModelConnectionPreferences(raw: string | null): ModelConnectionPreferences {
  if (raw === null) return DEFAULT_MODEL_CONNECTION_PREFERENCES;
  const value: unknown = JSON.parse(raw);
  if (
    !value ||
    typeof value !== 'object' ||
    !('order' in value) ||
    !isProviderIdList(value.order) ||
    !('disabled' in value) ||
    !isProviderIdList(value.disabled)
  )
    throw new Error('模型连接偏好格式无效');
  return { order: value.order, disabled: value.disabled };
}

export function orderModelConnections<T extends { providerId: string }>(
  entries: readonly T[],
  order: readonly string[],
): T[] {
  const positions = new Map([...new Set([...order, ...providerOrder])].map((id, i) => [id, i]));
  // 已知连接遵循同一顺序，未登记的分组保留原有相对位置并放在后面。
  return [...entries].sort(
    (a, b) =>
      (positions.get(a.providerId) ?? positions.size) -
      (positions.get(b.providerId) ?? positions.size),
  );
}

export function reorderModelConnections(
  preferences: ModelConnectionPreferences,
  orderedIds: string[],
): ModelConnectionPreferences {
  if (!isProviderIdList(orderedIds)) throw new Error('模型连接顺序无效');
  const visible = new Set(orderedIds);
  const order = [...new Set<string>([...preferences.order, ...providerOrder])];
  // 不在当前列表中的连接不参与拖动，也保留自己的位置。
  let index = 0;
  return { ...preferences, order: order.map((id) => (visible.has(id) ? orderedIds[index++] : id)) };
}

export function setModelConnectionEnabled(
  preferences: ModelConnectionPreferences,
  providerId: string,
  enabled: boolean,
): ModelConnectionPreferences {
  if (!providerIds.has(providerId)) throw new Error('无法设置未登记的模型连接');
  const disabled = new Set(preferences.disabled);
  if (enabled) disabled.delete(providerId);
  else disabled.add(providerId);
  return { ...preferences, disabled: [...disabled] };
}

import { findModelProvider } from './providers';

export type DisabledModelChoice = Readonly<{ providerId: string; modelId: string }>;

export function readDisabledModelChoices(raw: string | null): DisabledModelChoice[] {
  if (raw === null) return [];
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value)) throw new Error('停用模型列表无效');
  const seen = new Map<string, Set<string>>();
  return value.map((entry: unknown) => {
    if (
      !entry ||
      typeof entry !== 'object' ||
      !('providerId' in entry) ||
      typeof entry.providerId !== 'string' ||
      !findModelProvider(entry.providerId) ||
      !('modelId' in entry) ||
      typeof entry.modelId !== 'string' ||
      !entry.modelId.trim()
    ) {
      throw new Error('停用模型配置无效');
    }
    const ids = seen.get(entry.providerId) ?? new Set<string>();
    if (ids.has(entry.modelId)) throw new Error('停用模型重复');
    ids.add(entry.modelId);
    seen.set(entry.providerId, ids);
    return { providerId: entry.providerId, modelId: entry.modelId };
  });
}

import type { DictionaryPreference } from '@ririv/plugin-dictionary/contract';

export function readDictionaryPreferences(raw: string | null): DictionaryPreference[] {
  if (raw === null) return [];
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('词典设置必须是有序列表');
  const seen = new Set<string>();
  return data.map((item) => {
    if (!item || typeof item.id !== 'string' || !item.id ||
        typeof item.enabled !== 'boolean' || seen.has(item.id)) throw new Error('词典设置包含无效条目');
    seen.add(item.id);
    return { id: item.id, enabled: item.enabled };
  });
}

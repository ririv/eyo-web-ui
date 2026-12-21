import { parseAppPluginImageSource } from './imageConfiguration';
import { parseAppPluginRange } from './rangeConfiguration';
import type { AppPluginConfiguration, AppPluginManifest } from './types';

/** 所有应用包共用清单配置校验；缺失字段只采用清单声明的默认值。 */
export function resolveApplicationPluginConfiguration(
  manifest: AppPluginManifest,
  stored: unknown,
): AppPluginConfiguration {
  const fields = manifest.configuration?.fields ?? [];
  if (stored === null)
    return Object.freeze(
      Object.fromEntries(fields.map((field) => [field.key, field.defaultValue])),
    );
  if (!stored || typeof stored !== 'object' || Array.isArray(stored))
    throw new Error(`应用插件配置无效：${manifest.id}`);
  const record = stored as Record<string, unknown>;
  const removed = new Set(manifest.configuration?.removedKeys ?? []);
  const renamed = manifest.configuration?.renamedKeys ?? [];
  const expected = new Set(fields.map((field) => field.key));
  const sources = new Set(renamed.map((field) => field.from));
  const targets = new Set(renamed.map((field) => field.to));
  if (
    [...removed].some((key) => expected.has(key)) ||
    sources.size !== renamed.length ||
    targets.size !== renamed.length ||
    renamed.some(
      ({ from, to }) =>
        from === to ||
        expected.has(from) ||
        !expected.has(to) ||
        removed.has(from) ||
        removed.has(to),
    )
  )
    throw new Error(`应用插件配置字段声明冲突：${manifest.id}`);
  if (
    Object.keys(record).some((key) => !expected.has(key) && !removed.has(key) && !sources.has(key))
  )
    throw new Error(`应用插件配置包含未知字段：${manifest.id}`);
  const renamedValues = new Map(
    renamed
      .filter(({ from, to }) => Object.hasOwn(record, from) && !Object.hasOwn(record, to))
      .map(({ from, to }) => [to, record[from]]),
  );
  return Object.freeze(
    Object.fromEntries(
      fields.map((field) => {
        const value = Object.hasOwn(record, field.key)
          ? record[field.key]
          : renamedValues.has(field.key)
            ? renamedValues.get(field.key)
            : field.defaultValue;
        if (field.type === 'image') return [field.key, parseAppPluginImageSource(value)];
        if (field.type === 'range') return [field.key, parseAppPluginRange(value, field)];
        if (typeof value !== 'boolean')
          throw new Error(`应用插件布尔配置无效：${manifest.id}.${field.key}`);
        return [field.key, value];
      }),
    ),
  );
}

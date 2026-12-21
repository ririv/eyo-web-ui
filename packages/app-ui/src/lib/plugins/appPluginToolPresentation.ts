import type { LocalizedText } from '@ririv/app-plugin-runtime';

type AppPluginRunPresentation = Readonly<{
  name: LocalizedText | null;
}>;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function localizedText(value: unknown): LocalizedText | null {
  if (!isRecord(value) || typeof value.en !== 'string' || typeof value.zh !== 'string') return null;
  return { en: value.en, zh: value.zh };
}

/** 识别动态插件运行工具，并读取调用完成时固化的名称快照。 */
export function appPluginRunPresentation(
  data: Readonly<{ namespace: string | null; tool: string; output: string | null }>,
): AppPluginRunPresentation | null {
  if (data.namespace !== 'app_plugin' || data.tool !== 'run') return null;
  if (!data.output) return { name: null };

  let output: unknown;
  try {
    output = JSON.parse(data.output);
  } catch {
    return { name: null };
  }
  return { name: isRecord(output) ? localizedText(output.name) : null };
}

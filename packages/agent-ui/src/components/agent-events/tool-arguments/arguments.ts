import type { JsonValue } from '../../../model/index.js';
import { formatJsonDetail } from '../../../format/jsonDetail.js';

export type RawToolResult =
  | { type: 'text'; value: string }
  | { type: 'json'; value: JsonValue | readonly JsonValue[] };

export type RawToolArguments = Readonly<{
  input: RawToolResult;
  result: RawToolResult | null;
}>;

export function toolArguments(
  value: JsonValue,
  { result = null }: {
    result?: RawToolResult | null;
  } = {},
): RawToolArguments | null {
  return value === null && result === null ? null : { input: { type: 'json', value }, result };
}

export function rawToolCall(input: string, output: string | readonly JsonValue[]): RawToolArguments {
  return {
    input: { type: 'text', value: input },
    result: typeof output === 'string' ? { type: 'text', value: output } : { type: 'json', value: output },
  };
}

export function toolTextResult(value: string | null): RawToolResult | null {
  return value?.trim() ? { type: 'text', value } : null;
}

export function formatRawToolResult(result: RawToolResult): string {
  switch (result.type) {
    case 'text': return result.value;
    case 'json': return JSON.stringify(result.value, null, 2);
  }
}

export function formatRawToolArguments(source: RawToolArguments): string {
  return formatRawToolResult(source.input);
}

function embeddedJson(item: JsonValue): string | null {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  if (item.type !== 'inputText' && item.type !== 'input_text' && item.type !== 'text') return null;
  if (typeof item.text !== 'string' || Object.keys(item).length !== 2 || !/^\s*[{[]/.test(item.text)) return null;
  return formatJsonDetail(item.text);
}

/** 仅在打开详情时展开结果中的 JSON 文本，不改写工具参数、原始结果或媒体地址。 */
export function formatToolResultDetail(result: RawToolResult): string {
  if (result.type !== 'json' || !Array.isArray(result.value)) return formatRawToolResult(result);
  const items: readonly JsonValue[] = result.value;
  const formatted = items.map(embeddedJson);
  if (formatted.every((value) => value === null)) return formatRawToolResult(result);
  if (items.length === 1) return formatted[0]!;
  // 大图会使整体超过高亮预算，所以每段独立排版，不依赖外层再次格式化。
  const parts = items.map((item, index) =>
    (formatted[index] ?? JSON.stringify(item, null, 2)).replaceAll('\n', '\n  '));
  return '[\n  ' + parts.join(',\n  ') + '\n]';
}

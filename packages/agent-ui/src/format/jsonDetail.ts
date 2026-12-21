import { highlightCode } from '@ririv/shared-kit';

// 限制解析输入、格式化膨胀和高亮 DOM 数量；超过预算仍完整显示原文。
export const JSON_DETAIL_MAX_INPUT = 32_768;
const MAX_OUTPUT = 65_536;
const MAX_LINES = 500;
const MAX_DEPTH = 32;

export type JsonDetail =
  | { type: 'plain'; text: string }
  | { type: 'json'; text: string; html: string };

/** 仅格式化完整 JSON，保留数字字面量、重复键和字符串转义的原始含义。 */
export function formatJsonDetail(content: string): string | null {
  if (content.length > JSON_DETAIL_MAX_INPUT) return null;
  const source = content.trim();
  if (!source || !/^[{["\-\d]|^(?:true|false|null)$/.test(source)) return null;
  try {
    // 解析仅用于验证；不能 stringify 解析结果，否则大整数和重复键会丢失。
    JSON.parse(source);
  } catch {
    return null;
  }
  const tokens = source.match(/"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:]+/g)!;
  const parts: string[] = [];
  let depth = 0;
  let length = 0;
  let lines = 1;
  function append(text: string) {
    parts.push(text);
    length += text.length;
  }
  function newline() {
    append('\n' + '  '.repeat(depth));
    lines += 1;
  }
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === '{' || token === '[') {
      append(token);
      depth += 1;
      if (depth > MAX_DEPTH) return null;
      if (tokens[index + 1] !== '}' && tokens[index + 1] !== ']') newline();
    } else if (token === '}' || token === ']') {
      depth -= 1;
      if (tokens[index - 1] !== '{' && tokens[index - 1] !== '[') newline();
      append(token);
    } else if (token === ',') {
      append(token);
      newline();
    } else if (token === ':') append(': ');
    else append(token);
    if (length > MAX_OUTPUT || lines > MAX_LINES) return null;
  }
  return parts.join('');
}

export function renderJsonDetail(content: string): JsonDetail {
  const plain: JsonDetail = { type: 'plain', text: content };
  const text = formatJsonDetail(content);
  if (text === null) return plain;
  const highlighted = highlightCode(text, 'json');
  return highlighted.type === 'highlighted'
    ? { type: 'json', text, html: highlighted.html }
    : plain;
}

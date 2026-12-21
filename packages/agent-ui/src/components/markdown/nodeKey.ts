import type { MarkdownAstNode } from './types.js';

function sourceStart(node: MarkdownAstNode): string | null {
  const position = 'position' in node ? node.position : undefined;
  const start = position?.start;
  if (!start) return null;
  if (typeof start.offset === 'number') return String(start.offset);
  return `${start.line}:${start.column}`;
}

/** 保持流式增长节点的身份稳定，不把持续变化的结束位置写入 key。 */
export function markdownNodeKey(node: MarkdownAstNode, siblingIndex: number): string {
  return `${node.type}:${sourceStart(node) ?? 'unpositioned'}:${siblingIndex}`;
}

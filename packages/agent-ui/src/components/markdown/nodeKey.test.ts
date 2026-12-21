import { describe, expect, it } from 'vitest';
import type { MarkdownAstNode } from './types.js';
import { markdownNodeKey } from './nodeKey.js';

describe('markdownNodeKey', () => {
  it('节点内容增长时保持 key 稳定', () => {
    const before = {
      type: 'text',
      value: '流',
      position: {
        start: { line: 1, column: 1, offset: 0 },
        end: { line: 1, column: 2, offset: 1 },
      },
    } as MarkdownAstNode;
    const after = {
      ...before,
      value: '流式内容',
      position: {
        start: { line: 1, column: 1, offset: 0 },
        end: { line: 1, column: 5, offset: 4 },
      },
    } as MarkdownAstNode;

    expect(markdownNodeKey(after, 0)).toBe(markdownNodeKey(before, 0));
  });

  it('同一位置的兄弟节点仍可区分', () => {
    const node = { type: 'break' } as MarkdownAstNode;
    expect(markdownNodeKey(node, 0)).not.toBe(markdownNodeKey(node, 1));
  });
});

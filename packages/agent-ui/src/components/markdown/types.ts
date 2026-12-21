import type { RootContent } from 'mdast';

export type MarkdownAstNode = RootContent | MathNode | InlineMathNode;
export type MarkdownBlockType = MarkdownAstNode['type'];

export type MathNode = {
  type: 'math';
  value: string;
};

export type InlineMathNode = {
  type: 'inlineMath';
  value: string;
};

export type NodeWithChildren = MarkdownAstNode & {
  children?: MarkdownAstNode[];
};

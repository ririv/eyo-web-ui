import { createIncremarkParser } from '@incremark/core';

export type MarkdownFormulaData =
  | Readonly<{ type: 'inlineMath'; value: string }>
  | Readonly<{ type: 'math'; value: string }>;

/** Reconstructs Markdown math delimiters without modifying the original LaTeX. */
export function formulaMarkdown(formula: MarkdownFormulaData): string {
  return formula.type === 'math'
    ? ['$$', formula.value, '$$'].join('\n')
    : '$' + formula.value + '$';
}

type Ast = { type: string; value?: string; children?: Ast[] };

/** Takes formulas from the same Markdown grammar as chat, excluding code and unclosed draft blocks. */
export function draftFormulas(markdown: string): MarkdownFormulaData[] {
  if (!markdown.includes('$')) return [];
  const parser = createIncremarkParser({ gfm: true, math: true });
  parser.render(markdown);
  const formulas: MarkdownFormulaData[] = [];
  function collect(node: Ast) {
    if ((node.type === 'math' || node.type === 'inlineMath') && node.value?.trim()) {
      formulas.push({ type: node.type, value: node.value });
    } else {
      node.children?.forEach(collect);
    }
  }
  for (const block of parser.getCompletedBlocks()) collect(block.node as Ast);
  return formulas;
}

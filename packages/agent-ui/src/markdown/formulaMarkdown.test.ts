import { expect, it } from 'vitest';
import { draftFormulas, formulaMarkdown } from './formulaMarkdown.js';

it('预览识别行内、引用内块公式，排除代码和还没关闭的公式', () => {
  expect(draftFormulas([
    '行内 $x^2$，代码 ' + String.fromCharCode(96) + '$skip$' + String.fromCharCode(96),
    '', '> $$', '> \\frac{x}{y}', '> $$', '> 多行引用',
    '', '$$', '还在编辑',
  ].join('\n'))).toEqual([
    { type: 'inlineMath', value: 'x^2' },
    { type: 'math', value: '\\frac{x}{y}' },
  ]);
});

it('引用序列化公式分隔符时保留同一个 LaTeX 正文', () => {
  const formulas = [
    { type: 'inlineMath', value: '\\text{\\$ 3}' },
    { type: 'math', value: '\\begin{aligned}\na &= 1 \\\\\nb &= 2\n\\end{aligned}' },
  ] as const;
  expect(draftFormulas(formulas.map(formulaMarkdown).join('\n\n'))).toEqual(formulas);
});

import { expect, it } from 'vitest';
import { draftFormulas } from '@ririv/agent-ui';
import { editingFormula, nativeMathText, skillQuery } from './composerMath';

function previewMarkdown(text: string) {
  return editingFormula(text, text.length) ?? '';
}

it('未闭合公式仅为预览补分隔符，代码、转义与金额不预览', () => {
  expect(draftFormulas(previewMarkdown('解释 $x^2 + 1'))).toEqual([{ type: 'inlineMath', value: 'x^2 + 1' }]);
  expect(draftFormulas(previewMarkdown('$$\n\\frac{x}{y}'))).toEqual([{ type: 'math', value: '\\frac{x}{y}' }]);
  expect(draftFormulas(previewMarkdown('$$x^2$'))).toEqual([{ type: 'math', value: 'x^2' }]);
  for (const text of ['`$abc`', '\\$a', '$12.5', '$', '$x$', '$$\nx\n$$']) {
    expect(editingFormula(text, text.length)).toBeNull();
  }
});

it('多行公式完成时收起，删掉一个结束符立即恢复', () => {
  const body = 'a + b = c';
  for (const suffix of ['', '$', '$$', '$', '']) {
    expect(draftFormulas(previewMarkdown('$$\n' + body + '\n' + suffix))).toEqual(suffix === '$$' ? [] : [
      { type: 'math', value: body },
    ]);
  }
});

it('代码块内的美元符号不干扰后续未闭合公式，仅显示当前公式', () => {
  const text = ['$a$', '', '```sh', 'echo $HOME', '```', '', '再算 $b^2'].join('\n');
  expect(draftFormulas(previewMarkdown(text))).toEqual([
    { type: 'inlineMath', value: 'b^2' },
  ]);
});

it('光标移入、移出及跨公式切换时不显示其他公式', () => {
  const text = '😄 $a$ 正文 $b^2$。';
  expect(editingFormula(text, text.indexOf('$'))).toBeNull();
  expect(editingFormula(text, text.indexOf('a'))).toBe('$a$');
  expect(editingFormula(text, text.indexOf('a') + 1)).toBe('$a$');
  expect(editingFormula(text, text.indexOf('正'))).toBeNull();
  expect(editingFormula(text, text.indexOf('^'))).toBe('$b^2$');
  expect(editingFormula(text, text.indexOf('。'))).toBeNull();
  expect(editingFormula('$a\n正文', 4)).toBeNull();
});

it('只在独立的技能触发符或名称前缀上提供候选', () => {
  function at(marked: string) {
    const caret = marked.indexOf('|');
    const text = marked.replace('|', '');
    return skillQuery(text, text.lastIndexOf('$', caret - 1), caret);
  }
  expect(at('$|')).toEqual({ query: '' });
  expect(at('解释 $x$ $chat-|')).toEqual({ query: 'chat-' });
  expect(at('`$x` $技能|')).toEqual({ query: '技能' });
  for (const text of ['$$|', '$x$|', '$x + $|', '$|x$', '$x|$', '$x^2|', '$\\frac|', '\\$|', '$$\nx\n$|', '`$|`']) {
    expect(at(text), text).toBeNull();
  }
});

it('原生技能胶囊中的美元符号不参与配对，保留光标偏移', () => {
  const text = nativeMathText({
    text: '$abc $x',
    mentions: [{ start: 0, end: 4, data: { mentionType: 'skill', name: 'abc', path: '/abc', label: '$abc', displayName: 'abc' } }],
  });
  expect(skillQuery(text, 5, 7)).toEqual({ query: 'x' });
  expect(draftFormulas(previewMarkdown(text))).toEqual([{ type: 'inlineMath', value: 'x' }]);
});

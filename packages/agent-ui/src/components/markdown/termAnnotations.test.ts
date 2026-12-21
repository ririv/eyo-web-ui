import { expect, it } from 'vitest';
import { collectProseRuns, commitTermJobs, planTermJobs, projectTermRanges } from './termAnnotations';
import { MarkdownStreamPresenter, type MarkdownBlock } from '../../markdown';

function presenter() {
  let blocks: MarkdownBlock[] = [];
  const markdown = new MarkdownStreamPresenter((output) => { blocks = output.blocks; });
  return (content: string, streaming: boolean) => {
    markdown.update({ itemKey: 'stream', content, streaming });
    return collectProseRuns(blocks);
  };
}

it('保留已确认的前缀，只重查词条待定的尾部及新字符', () => {
  const render = presenter();
  const partial = render('Transformer, To', true);
  const first = planTermJobs(partial, new Map());
  expect(first.map((job) => job.input)).toEqual([{ text: 'Transformer, To', complete: false }]);
  const reply = [{ settled: 13, ranges: [{ start: 0, end: 11 }] }];
  const next = render('Transformer, Token.', true);
  const cached = commitTermJobs(first, reply, next, new Map());
  expect(projectTermRanges(next, cached).get(next[0].node)).toEqual([{ start: 0, end: 11 }]);
  expect(planTermJobs(next, cached).map((job) => job.input)).toEqual([{ text: 'Token.', complete: false }]);
});

it('忽略代码和 Markdown 外链，不覆盖原有链接', () => {
  const runs = presenter()('前缀 `Token` 和 [Transformer](https://example.test/) 最后一段。', false);
  expect(runs.map((run) => run.text)).toEqual(['前缀 ', ' 和 ', ' 最后一段。']);
});

it('在字面文本被重新解析为链接时拒绝迟到的结果', () => {
  const render = presenter();
  const pending = render('Transformer', true);
  const jobs = planTermJobs(pending, new Map());
  const settled = render('[Transformer](https://example.test)', false);
  const cache = commitTermJobs(jobs, [{ settled: 11, ranges: [{ start: 0, end: 11 }] }], settled, new Map());
  expect(cache.size).toBe(0);
});

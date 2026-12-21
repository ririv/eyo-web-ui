import { expect, it } from 'vitest';
import { mergeDictionaryMatches } from './dictionaryMatchQueue';

it('保留多个词典的不同词条，对同一段文本只标一次最长匹配', () => {
  expect(mergeDictionaryMatches([
    { settled: 12, ranges: [{ start: 0, end: 3 }, { start: 10, end: 12 }] },
    { settled: 12, ranges: [{ start: 0, end: 6 }, { start: 7, end: 9 }] },
  ])).toEqual({ settled: 12, ranges: [
    { start: 0, end: 6 }, { start: 7, end: 9 }, { start: 10, end: 12 },
  ] });
});

it('不同词典的确认位置跨过一组重叠词条时，保留整组待下一批匹配', () => {
  expect(mergeDictionaryMatches([
    { settled: 6, ranges: [{ start: 0, end: 1 }, { start: 3, end: 5 }] },
    { settled: 9, ranges: [{ start: 4, end: 8 }] },
  ])).toEqual({ settled: 3, ranges: [{ start: 0, end: 1 }] });
});

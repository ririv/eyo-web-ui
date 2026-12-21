import { expect, it } from 'vitest';
import { formatRawToolArguments, formatRawToolResult, rawToolCall } from './tool-arguments/arguments.js';
import { searchOutputPages } from './webSearchOutput.js';

it('DeepSeek 输出中的网页可以展示，原始参数、摘要和日期不被展开区的投影替换', () => {
  const input = '{ "search_query": [{ "q": "Vite" }] }';
  const page = { title: 'Getting Started', url: 'https://vite.dev/guide/', snippet: 'Scaffolding', publish_date: null };
  const output = [{
    type: 'input_text',
    text: JSON.stringify([
      { query: 'Vite', results: [page, { ...page, title: '重复项' }] },
      { query: '文档', results: [{ ...page, url: 'javascript:void(0)' }] },
    ]),
  }];
  expect(searchOutputPages({ arguments: input, output, failed: false })).toEqual([{
    title: page.title,
    url: page.url,
  }]);
  const details = rawToolCall(input, output);
  expect(formatRawToolArguments(details)).toBe(input);
  expect(JSON.parse(formatRawToolResult(details.result!))).toEqual(output);
});

it('失败只保留原始错误，不拼造搜索链接', () => {
  const output = 'HTTP 429';
  expect(searchOutputPages({ arguments: '{}', output, failed: true })).toEqual([]);
  expect(formatRawToolResult(rawToolCall('{}', output).result!)).toBe(output);
});

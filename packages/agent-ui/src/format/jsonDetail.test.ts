import { describe, expect, it } from 'vitest';
import { JSON_DETAIL_MAX_INPUT, renderJsonDetail } from './jsonDetail.js';

describe('工具详情 JSON 展示', () => {
  it('格式化完整 JSON 并使用共享代码高亮', () => {
    const result = renderJsonDetail('{"query":"Fibonacci","count":3,"ok":true}');
    expect(result.type).toBe('json');
    expect(result.text).toBe('{\n  "query": "Fibonacci",\n  "count": 3,\n  "ok": true\n}');
    if (result.type === 'json') expect(result.html).toContain('hljs-attr');
  });
  it('保留大整数、重复键、转义和指数，不通过 JS 数值重写内容', () => {
    const result = renderJsonDetail('{"n":9007199254740993,"n":1e400,"x":"a\\n\\\"b"}');
    expect(result.type).toBe('json');
    expect(result.text).toContain('9007199254740993');
    expect(result.text).toContain('1e400');
    expect(result.text.match(/"n"/g)).toHaveLength(2);
    expect(result.text).toContain('"a\\n\\\"b"');
  });
  it.each(['{}', '[]', '[{},[],1]', 'null', 'false', '12', '"文本"'])(
    '支持合法 JSON：%s',
    (source) => {
      const result = renderJsonDetail(source);
      expect(result.type).toBe('json');
      expect(JSON.parse(result.text)).toEqual(JSON.parse(source));
    },
  );
  it.each(['普通结果', '{"incomplete":', '{bad}', '{}\n{}', '```json\n{}\n```'])(
    '非完整 JSON 保留原文：%s',
    (source) => {
      expect(renderJsonDetail(source)).toEqual({ type: 'plain', text: source });
    },
  );
  it('超长、超深、过多行时不创建高亮片段，不截断内容', () => {
    for (const source of [
      JSON.stringify({ text: 'x'.repeat(JSON_DETAIL_MAX_INPUT) }),
      '['.repeat(40) + '0' + ']'.repeat(40),
      JSON.stringify(Array.from({ length: 600 }, (_, index) => index)),
    ])
      expect(renderJsonDetail(source)).toEqual({ type: 'plain', text: source });
  });
  it('高亮器转义 HTML，不把结果内容作为标签执行', () => {
    const result = renderJsonDetail('{"html":"<img src=x onerror=alert(1)>"}');
    expect(result.type).toBe('json');
    if (result.type === 'json') {
      expect(result.html).not.toContain('<img');
      expect(result.html).toContain('&lt;img');
    }
  });
});

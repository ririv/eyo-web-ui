import { describe, expect, it } from 'vitest';
import { parseVisualizeMarker } from './visualizeMarker.js';
import { createIncremarkParser } from '@incremark/core';

describe('visualize 引用', () => {
  it('识别文件、标题和宽度提示，包括含下划线的路径', () => {
    const raw = 'visualize{"path":"/a_b/c_d.html","title":"示例","mode":"wide"}';
    const parser = createIncremarkParser();
    parser.render(raw);
    parser.finalize();
    const block = parser.getCompletedBlocks()[0]!;
    expect(block.node.type).toBe('paragraph');
    expect(parseVisualizeMarker(block.rawText)).toEqual({
      type: 'file',
      path: '/a_b/c_d.html',
      title: '示例',
      mode: 'wide',
    });
  });
  it('区分分片、无效标记和普通示例', () => {
    expect(parseVisualizeMarker('visualize{"pa')).toEqual({ type: 'pending' });
    expect(parseVisualizeMarker('visualize{"path":"https://example.com/a.html"}')).toEqual({
      type: 'invalid',
    });
    expect(parseVisualizeMarker('visualize{"path":"/a.html","mode":"unknown"}')).toEqual({
      type: 'invalid',
    });
    expect(parseVisualizeMarker('`visualize{"path":"/a.html"}`')).toEqual({ type: 'none' });
  });
});

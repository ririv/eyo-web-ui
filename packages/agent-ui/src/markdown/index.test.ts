import { describe, expect, it } from 'vitest';
import { MarkdownStreamPresenter, type MarkdownBlock } from './streamPresenter.js';

function createPresenter() {
  const outputs: MarkdownBlock[][] = [];
  const presenter = new MarkdownStreamPresenter(({ blocks }) => outputs.push(blocks));
  return { presenter, outputs };
}

function renderShape(blocks: MarkdownBlock[] | undefined) {
  return JSON.parse(
    JSON.stringify(
      blocks?.map((block) => block.node),
      (key, value) => (key === 'position' ? undefined : value),
    ),
  );
}

describe('MarkdownStreamPresenter', () => {
  it('逐字符流式输出与一次性解析结果等价', () => {
    const markdown = [
      '## 标题',
      '',
      '包含 **粗体**、`code` 和 [链接](https://example.com)。',
      '',
      '- 第一项',
      '- 第二项',
      '',
      '> 引用内容',
    ].join('\n');
    const streamed = createPresenter();
    for (let index = 1; index <= markdown.length; index += 1) {
      streamed.presenter.update({
        itemKey: 'streamed',
        content: markdown.slice(0, index),
        streaming: true,
      });
    }
    streamed.presenter.update({ itemKey: 'streamed', content: markdown, streaming: false });

    const complete = createPresenter();
    complete.presenter.update({ itemKey: 'complete', content: markdown, streaming: false });

    expect(renderShape(streamed.outputs.at(-1))).toEqual(renderShape(complete.outputs.at(-1)));
  });

  it('后续增量不会替换已完成块的对象身份', () => {
    const { presenter, outputs } = createPresenter();
    presenter.update({ itemKey: 'message', content: '第一段。\n\n', streaming: true });
    const stableBlock = outputs.at(-1)?.[0];
    const stableNode = stableBlock?.node;

    presenter.update({
      itemKey: 'message',
      content: '第一段。\n\n第二段仍在生成',
      streaming: true,
    });

    expect(outputs.at(-1)?.[0]).toBe(stableBlock);
    expect(outputs.at(-1)?.[0]?.node).toBe(stableNode);
  });

  it.each([false, true])('HTML 兄弟块即使共享解析位置也保留顺序和唯一渲染键（流式 %s）', (streaming) => {
    const { presenter, outputs } = createPresenter();
    const markdown = '先写一段正文。\n\n<div>甲</div><div>乙</div>\n\n结束。';
    if (streaming) {
      for (let end = 3; end <= markdown.length; end += 3) {
        presenter.update({ itemKey: 'reasoning', content: markdown.slice(0, end), streaming: true });
      }
    }
    presenter.update({ itemKey: 'reasoning', content: markdown, streaming: false });

    for (const blocks of outputs) {
      expect(new Set(blocks.map((block) => block.renderKey)).size).toBe(blocks.length);
    }
    expect(outputs.at(-1)?.map((block) => block.node.type)).toEqual([
      'paragraph', 'htmlElement', 'htmlElement', 'paragraph',
    ]);
    const nodes = JSON.stringify(renderShape(outputs.at(-1)));
    expect(nodes).toContain('甲');
    expect(nodes).toContain('乙');
    expect(nodes.indexOf('甲')).toBeLessThan(nodes.indexOf('乙'));
  });
});

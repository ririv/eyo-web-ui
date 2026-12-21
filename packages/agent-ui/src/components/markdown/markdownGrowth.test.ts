import { expect, it, vi } from 'vitest';
import { createMarkdownGrowth, isMarkdownStreamAppend } from './markdownGrowth.js';

it('限定为同一条流式正文的追加，允许最后一个增量随完成通知一起到达', () => {
  const previous = { itemKey: 'reply', content: '一行', streaming: true };
  expect(isMarkdownStreamAppend(previous, { ...previous, content: '一行\n下一行', streaming: false }))
    .toBe(true);
  expect(isMarkdownStreamAppend(previous, { ...previous, streaming: false })).toBe(false);
  expect(isMarkdownStreamAppend(previous, { ...previous, itemKey: 'history', content: '一行。' }))
    .toBe(false);
  expect(isMarkdownStreamAppend(previous, { ...previous, content: '替换' })).toBe(false);
});

it('让新增高度参与逐帧布局，下一行到来时从当前可见高度继续', () => {
  let height = 24;
  let viewportHeight = 24;
  const animation = {
    cancel: vi.fn(),
    onfinish: null,
  };
  const animate = vi.fn((_keyframes: Keyframe[], _options: KeyframeAnimationOptions) => ({
    ...animation,
  }));
  const viewport = { animate, getBoundingClientRect: () => ({ height: viewportHeight }) } as unknown as HTMLElement;
  const content = { getBoundingClientRect: () => ({ height }) } as unknown as HTMLElement;
  const growth = createMarkdownGrowth();

  growth.beforeAppend(viewport, content)();
  expect(animate).not.toHaveBeenCalled();

  const firstLine = growth.beforeAppend(viewport, content);
  height = 48;
  firstLine();
  expect(animate).toHaveBeenLastCalledWith(
    [{ height: '24px', overflow: 'clip' }, { height: '48px', overflow: 'clip' }],
    expect.objectContaining({ duration: 160, fill: 'backwards' }),
  );
  viewportHeight = 36;
  growth.beforeAppend(viewport, content)();
  expect(animate).toHaveBeenCalledTimes(1);
  expect(animation.cancel).not.toHaveBeenCalled();

  const secondLine = growth.beforeAppend(viewport, content);
  height = 72;
  secondLine();
  expect(animate.mock.calls[1]?.[0]).toEqual([
    { height: '36px', overflow: 'clip' }, { height: '72px', overflow: 'clip' },
  ]);
  expect(animation.cancel).toHaveBeenCalledTimes(1);
});

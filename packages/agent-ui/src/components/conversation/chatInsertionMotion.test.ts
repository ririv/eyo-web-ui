// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { animateInsertedRow, conversationInsertionDuration } from './chatInsertionMotion.js';

it.each([
  [22, 160], [38, 160], [57, 176], [76, 192], [98, 208],
  [114, 220], [228, 280], [304, 300], [1000, 300],
])('新增 %dpx 时，同批播放 %dms', (height, duration) => {
  expect(conversationInsertionDuration(height)).toBe(duration);
});

it.each([[37, 16], [21, 0]])('新行高 %d、留白 %d 时，整行放得下才淡入', (totalHeight, padding) => {
  const row = document.createElement('div');
  const content = document.createElement('div');
  row.append(content);
  const height = vi.spyOn(row, 'animate');
  const reveal = vi.spyOn(content, 'animate');

  animateInsertedRow(row, content, totalHeight, padding, 220);

  expect(height).toHaveBeenCalledExactlyOnceWith(
    [
      { height: '0px', overflow: 'clip' },
      { offset: 0.65, height: `${totalHeight - padding / 2}px`, overflow: 'clip' },
      { height: `${totalHeight}px`, overflow: 'clip' },
    ],
    { duration: 220, easing: 'ease-out', fill: 'backwards' },
  );
  expect(reveal).toHaveBeenCalledExactlyOnceWith(
    [
      { opacity: 0, translate: '0 6px', paddingBlockStart: '0px' },
      { offset: 0.65, opacity: 0, translate: 'none', paddingBlockStart: `${padding / 2}px` },
      { opacity: 1, translate: 'none', paddingBlockStart: `${padding}px` },
    ],
    height.mock.calls[0][1],
  );
});

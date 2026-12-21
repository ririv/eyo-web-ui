// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { readReadingPosition, writeReadingPosition } from './readingPosition';
beforeEach(() => localStorage.clear());
it('保存锚点和跟随状态，并只保留最近一百个会话', () => {
  for (let index = 0; index < 101; index++)
    writeReadingPosition(localStorage, String(index), { type: 'following' });
  expect(readReadingPosition(localStorage, '0')).toBeUndefined();
  expect(readReadingPosition(localStorage, '100')).toEqual({ type: 'following' });
  writeReadingPosition(localStorage, '1', { type: 'reading', anchorId: 'turn:a', offset: -62.5 });
  expect(readReadingPosition(localStorage, '1')).toEqual({
    type: 'reading',
    anchorId: 'turn:a',
    offset: -62.5,
  });
});

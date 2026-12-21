import { expect, it } from 'vitest';
import { SKETCH_TEXT_INSET, sketchTextFrame, sketchTextSize } from './sketchTextFrame';
import { fitSketchViewport } from './sketchViewport';

const measure = (line: string, fontSize: number) => (line.length * fontSize) / 2;
const fontSize = 20;

it('文字包围框按最长一行和全部显式换行计算，能随内容缩回', () => {
  expect(sketchTextSize('画', fontSize, measure)).toEqual({ width: 10, height: 24 });
  expect(sketchTextSize('这是一行\n另一行\n', fontSize, measure)).toEqual({
    width: 40,
    height: 72,
  });
  expect(sketchTextSize('画', fontSize * 2, measure)).toEqual({ width: 20, height: 48 });
});

it('画布靠边落下的空稿和长文字都给插入光标留出边距', () => {
  const view = fitSketchViewport({ width: 320, height: 720 }, []);
  const at: [number, number, number] = [950, 1350, 0];
  const frameFor = (text: string) =>
    sketchTextFrame(view, at, fontSize, sketchTextSize(text, fontSize, measure));
  const empty = frameFor('');
  const twoLines = frameFor('这是一行\n另一行');
  expect(empty.width).toBeLessThan(20);
  expect(twoLines.width).toBeGreaterThan(empty.width);
  expect(twoLines.height).toBeGreaterThan(empty.height);
  expect(twoLines.x).toBeLessThan(empty.x);
  expect(twoLines.x + twoLines.width + SKETCH_TEXT_INSET).toBeLessThan(320);
  expect(twoLines.y + twoLines.height + SKETCH_TEXT_INSET).toBeLessThan(720);
});

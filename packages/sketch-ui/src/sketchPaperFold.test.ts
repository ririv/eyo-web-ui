import { expect, it } from 'vitest';
import { makeSketchPaperFold, projectPaperPoint } from './sketchPaperFold';
import { sketchPaperLighting } from './sketchPaperLighting';

const page = { width: 360, height: 720, corner: { x: 38, y: 692 } };

it('向内拖动后，反折的原纸角跟到同一手指位移', () => {
  const lift = { x: 150, y: -104 };
  const frame = makeSketchPaperFold(page, lift, 0)!;
  const tip = projectPaperPoint(frame.bands.at(-1)!.transform, page.corner);
  expect(tip.x).toBeCloseTo(page.corner.x + lift.x);
  expect(tip.y).toBeCloseTo(page.corner.y + lift.y);
  expect(frame.frontClip).toContain('38.000px 692.000px');
});

it('靠近折痕的弧度限在窄区域，两端连续，纸背保留原图案的映射', () => {
  const frame = makeSketchPaperFold(page, { x: 160, y: 0 }, 0)!;
  expect(frame.bend).toBeLessThanOrEqual(6);
  expect(frame.bands).toHaveLength(3);
  for (let i = 1; i < frame.bands.length; i++) {
    const pointOnSeam = { x: frame.crease - i * frame.bend, y: 290 };
    const a = projectPaperPoint(frame.bands[i - 1].transform, pointOnSeam);
    const b = projectPaperPoint(frame.bands[i].transform, pointOnSeam);
    expect(a.x).toBeCloseTo(b.x);
    expect(a.y).toBeCloseTo(b.y);
  }
});

it('光影以折痕为起点并沿纸背展开，边界与折起的纸一致', () => {
  const frame = makeSketchPaperFold(page, { x: 160, y: 0 }, 0)!;
  expect(sketchPaperLighting(frame)).toEqual({
    transform: 'matrix(80 0 0 346 118 346)',
    outline: frame.outerBack.map(({ x, y }) => `${x},${y}`).join(' '),
  });
});

it('没有拉起时不遮挡笔迹，翻完后纸背在画布外，正面也不残留安全区边角', () => {
  expect(makeSketchPaperFold(page, { x: 0, y: 0 }, 0)).toBeNull();
  const frame = makeSketchPaperFold(page, { x: 160, y: 0 }, 1)!;
  expect(frame.frontClip).toContain('0.000px 720.000px');
  expect(Math.min(...frame.outerBack.map(({ x }) => x))).toBeGreaterThan(page.width);
});

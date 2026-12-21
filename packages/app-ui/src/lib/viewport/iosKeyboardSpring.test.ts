import { expect, it } from 'vitest';
import { createKeyboardTrack, type KeyboardCurve } from './iosKeyboardSpring';

const spring: KeyboardCurve = {
  kind: 'spring', mass: 1, stiffness: 555.0265, damping: 47.118, velocity: 0, seconds: 0.3833, overdamping: false,
};

function positions(from: number, to: number, curve: KeyboardCurve = spring) {
  return createKeyboardTrack(from, to, 0, curve).frames().map(({ offset, transform }) => ({
    offset, y: Number.parseFloat(transform.slice('translateY('.length)),
  }));
}

it('弹出末段输入栏与原生工具栏一起减速，不先到终点再拉开间距', () => {
  // iPhone 真机：工具栏从 874 到 471，输入栏还需扣除 34 pt 的底部安全区。
  const frames = positions(831, 462);
  // 取自 Build 56 第二次弹出末段的历史栏上缘（pt），时间按参考弹簧对齐（ms）。
  // 保留原生坐标作为独立参照，不用被测的网页曲线反算期望值。
  const samples = [[258, 478], [292, 474.33], [325, 472.67], [358, 472], [383.3, 471]];
  for (const [ms, toolbar] of samples) {
    const t = ms / 383.3;
    const i = frames.findIndex(frame => frame.offset >= t);
    const a = frames[i - 1];
    const b = frames[i];
    const bottom = a.y + (b.y - a.y) * (t - a.offset) / (b.offset - a.offset);
    // 9 pt 是停靠后的间距。工具栏移动 403 pt 时输入栏移动 369 pt，
    // 未走完的安全区也要按相同进度扣掉，不能把它当成时序误差。
    const expectedGap = 9 + 34 * (toolbar - 471) / (874 - 471);
    expect(Math.abs(toolbar - bottom - expectedGap)).toBeLessThan(1);
  }
});

it.each([[0, -369], [-369, 0], [-152.5, -369]])('从 %s 到 %s 只向终点移动', (from, to) => {
  const frames = positions(from, to);
  expect(frames[0]).toEqual({ offset: 0, y: from });
  expect(frames.at(-1)).toEqual({ offset: 1, y: to });
  for (let i = 1; i < frames.length; i++) {
    expect(frames[i].offset).toBeGreaterThan(frames[i - 1].offset);
    expect((frames[i].y - frames[i - 1].y) * (to - from)).toBeGreaterThan(0);
  }
});

it('按本次 UIKit 贝塞尔控制点插值，不套用预定义弹簧', () => {
  const frames = positions(0, -400, { kind: 'bezier', points: [0, 0, 1, 1] });
  expect(frames.find(p => p.offset === 0.25)?.y).toBeCloseTo(-100, 3);
});

it('使用 UIKit 给出的弹簧时长及阻尼上限', () => {
  const frames = positions(0, -400, {
    kind: 'spring', mass: 3, stiffness: 1000, damping: 500, seconds: 0.5, velocity: 0, overdamping: false,
  });
  const value = (x: number) => 1 - (1 + x) * Math.exp(-x);
  const end = Math.sqrt(1000 / 3) * 0.5;
  expect(frames.find(p => p.offset === 0.25)?.y).toBeCloseTo(-400 * value(end / 4) / value(end), 5);
});

it('两次改高前后当前位置连续，后续关键帧始终上行且时间轴不延长', () => {
  const track = createKeyboardTrack(0, -85, 0, spring);
  const y = (frame: { transform: string }) => Number.parseFloat(frame.transform.slice('translateY('.length));
  for (const [ms, target] of [[87, -301], [115, -369]]) {
    const t = ms / 383;
    const before = track.frames();
    const index = before.findIndex(frame => frame.offset >= t);
    const a = before[index - 1];
    const b = before[index];
    const current = y(a) + (y(b) - y(a)) * (t - a.offset) / (b.offset - a.offset);
    const after = track.retarget(t, target);
    expect(after.slice(0, index)).toEqual(before.slice(0, index));
    expect(after[index].offset).toBe(t);
    expect(y(after[index])).toBeCloseTo(current, 6);
    expect(after.at(-1)).toEqual({ offset: 1, transform: `translateY(${target}px)` });
    expect(after.every((frame, i) => !i || y(frame) < y(after[i - 1]))).toBe(true);
  }
});

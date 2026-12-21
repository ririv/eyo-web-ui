import { expect, it } from 'vitest';
import {
  paperFoldDistance,
  paperFoldLimits,
  paperReleaseIntent,
  paperRestoreFrame,
  paperTurnPose,
  paperTurnProgress,
} from './sketchPagePeel';

it('纸角只响应朝画布内侧的位移，并限制折角不超过画板短边', () => {
  const { limit } = paperFoldLimits(360, 720);
  expect(paperFoldDistance(-42, -24, limit)).toBe(0);
  expect(paperFoldDistance(70, 70, limit)).toBe(70);
  expect(paperFoldDistance(800, 800, limit)).toBe(limit);
});

it('小幅拖动不够撕页，正常向内拖动能达到门槛', () => {
  const { threshold, limit } = paperFoldLimits(360, 720);
  expect(paperFoldDistance(24, 35, limit)).toBeLessThan(threshold);
  expect(paperFoldDistance(100, 100, limit)).toBeGreaterThanOrEqual(threshold);
  expect(paperFoldLimits(40, 80).threshold).toBeLessThanOrEqual(paperFoldLimits(40, 80).limit);
});

it('折痕反馈在达到门槛的瞬间切换，拖回后松手仍然弹回', () => {
  const limits = paperFoldLimits(360, 720);
  const { threshold } = limits;
  const pulls = [threshold - 1, threshold, threshold + 5, threshold - 1];
  expect(pulls.map((distance) => paperReleaseIntent(distance, distance, limits))).toEqual([
    'return',
    'turn',
    'turn',
    'return',
  ]);
  expect(paperReleaseIntent(threshold * 2, -4, limits)).toBe('return');
});

it('松手后先起速再放缓，不在开头立刻翻过大半页', () => {
  expect(paperTurnProgress(0)).toBe(0);
  expect(paperTurnProgress(0.2)).toBeLessThan(0.2);
  expect(paperTurnProgress(0.5)).toBeCloseTo(0.55);
  expect(1 - paperTurnProgress(0.9)).toBeLessThan(paperTurnProgress(0.1));
  expect(paperTurnProgress(1)).toBe(1);
});

it('撤销翻页从纸面离场处回到原折角，末段把原纸完全压平', () => {
  const lift = { x: 120, y: -90 };
  expect(paperTurnPose(lift, 200)).toEqual({ normalizedLift: { x: 0.6, y: -0.45 } });
  expect(paperRestoreFrame(lift, 0)).toEqual({ progress: 1, lift });
  const middle = paperRestoreFrame(lift, 0.5);
  expect(middle.progress).toBeGreaterThan(0);
  expect(middle.progress).toBeLessThan(1);
  expect(middle.lift).toEqual(lift);
  const flattened = paperRestoreFrame(lift, 0.9);
  expect(flattened.progress).toBe(0);
  expect(flattened.lift.x).toBeLessThan(lift.x);
  expect(
    Math.hypot(paperRestoreFrame(lift, 1).lift.x, paperRestoreFrame(lift, 1).lift.y),
  ).toBeCloseTo(0);
});

import { describe, expect, it } from 'vitest';
import { createDragTracker } from './drag';

describe('createDragTracker', () => {
  it('keeps continuous horizontal movement', () => {
    const tracker = createDragTracker('x');

    tracker.start({ x: 100, y: 20, time: 0 });
    expect(tracker.move({ x: 70, y: 80, time: 100 })).toEqual({
      deltaX: -30,
      deltaY: 0,
      distance: 30,
      duration: 100,
    });
  });

  it('clears the active drag after ending or cancelling', () => {
    const tracker = createDragTracker();

    tracker.start({ x: 0, y: 0, time: 0 });
    tracker.end({ x: 10, y: 10, time: 100 });
    expect(tracker.move({ x: 20, y: 20, time: 200 })).toBeNull();

    tracker.start({ x: 0, y: 0, time: 0 });
    tracker.cancel();
    expect(tracker.end({ x: 20, y: 20, time: 200 })).toBeNull();
  });

  it('松手速度只看最近一段位移：慢拖之后甩出去仍按甩动计算', () => {
    const tracker = createDragTracker('x');

    tracker.start({ x: 300, y: 0, time: 0 });
    tracker.move({ x: 290, y: 5, time: 400 });
    tracker.move({ x: 280, y: 9, time: 800 });
    tracker.move({ x: 240, y: 12, time: 850 });
    const release = tracker.end({ x: 200, y: 20, time: 900 });

    // 整段平均只有 -100 / 900 ≈ -0.11，最近 100ms 才是 -80 / 100。
    expect(release?.velocityX).toBeCloseTo(-0.8);
    expect(release?.velocityY).toBe(0);
    expect(release?.deltaX).toBe(-100);
  });

  it('停住之后再松手，速度归零', () => {
    const tracker = createDragTracker();

    tracker.start({ x: 0, y: 0, time: 0 });
    tracker.move({ x: -120, y: 0, time: 80 });
    const release = tracker.end({ x: -120, y: 0, time: 400 });

    expect(release?.velocityX).toBe(0);
    expect(release?.velocityY).toBe(0);
  });

  it('窗口内只有起点时按起点测速，同一时刻松手不除以零', () => {
    const tracker = createDragTracker();

    tracker.start({ x: 0, y: 0, time: 0 });
    expect(tracker.end({ x: -30, y: 40, time: 50 })).toMatchObject({
      velocityX: -0.6,
      velocityY: 0.8,
    });

    tracker.start({ x: 0, y: 0, time: 10 });
    expect(tracker.end({ x: -30, y: 0, time: 10 })).toMatchObject({
      velocityX: 0,
      velocityY: 0,
    });
  });
});

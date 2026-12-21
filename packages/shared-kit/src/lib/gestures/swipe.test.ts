import { describe, expect, it } from 'vitest';
import { createSwipeRecognizer } from './swipe';

describe('createSwipeRecognizer', () => {
  it('recognizes a downward swipe after the threshold', () => {
    const recognizer = createSwipeRecognizer({ direction: 'down', threshold: 56 });

    recognizer.start({ x: 10, y: 100, time: 0 });

    expect(recognizer.end({ x: 12, y: 170, time: 200 })).toMatchObject({
      direction: 'down',
      deltaX: 2,
      deltaY: 70,
      distance: expect.closeTo(70, 0.01),
    });
  });

  it('rejects the wrong direction and short movement', () => {
    const recognizer = createSwipeRecognizer({ direction: 'down', threshold: 56 });

    recognizer.start({ x: 10, y: 100, time: 0 });
    expect(recognizer.end({ x: 10, y: 40, time: 100 })).toBeNull();

    recognizer.start({ x: 10, y: 100, time: 200 });
    expect(recognizer.end({ x: 10, y: 140, time: 300 })).toBeNull();
  });

  it('rejects a gesture that takes too long', () => {
    const recognizer = createSwipeRecognizer({ maxDuration: 300 });

    recognizer.start({ x: 0, y: 0, time: 0 });
    expect(recognizer.end({ x: 0, y: 100, time: 301 })).toBeNull();
  });
});

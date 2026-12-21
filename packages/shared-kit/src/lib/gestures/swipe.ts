export type SwipeDirection = 'up' | 'down' | 'left' | 'right';

export type SwipePoint = Readonly<{
  x: number;
  y: number;
  time: number;
}>;

export type SwipeGestureDetail = Readonly<{
  direction: SwipeDirection;
  deltaX: number;
  deltaY: number;
  distance: number;
  duration: number;
  velocity: number;
}>;

export type SwipeRecognizerOptions = Readonly<{
  threshold?: number;
  direction?: SwipeDirection | readonly SwipeDirection[];
  maxDuration?: number;
}>;

function matchesDirection(
  direction: SwipeDirection,
  expected: SwipeRecognizerOptions['direction'],
) {
  if (!expected) return true;
  return Array.isArray(expected) ? expected.includes(direction) : expected === direction;
}

function resolveDirection(deltaX: number, deltaY: number): SwipeDirection {
  if (Math.abs(deltaX) >= Math.abs(deltaY)) return deltaX >= 0 ? 'right' : 'left';
  return deltaY >= 0 ? 'down' : 'up';
}

export function createSwipeRecognizer(options: SwipeRecognizerOptions = {}) {
  const threshold = options.threshold ?? 48;
  const maxDuration = options.maxDuration ?? 1200;
  let startPoint: SwipePoint | null = null;

  return {
    start(point: SwipePoint) {
      startPoint = point;
    },

    end(point: SwipePoint): SwipeGestureDetail | null {
      if (!startPoint) return null;

      const deltaX = point.x - startPoint.x;
      const deltaY = point.y - startPoint.y;
      const duration = Math.max(0, point.time - startPoint.time);
      const distance = Math.hypot(deltaX, deltaY);
      const direction = resolveDirection(deltaX, deltaY);
      const velocity = duration > 0 ? distance / duration : 0;
      startPoint = null;

      if (
        distance < threshold ||
        duration > maxDuration ||
        !matchesDirection(direction, options.direction)
      ) {
        return null;
      }

      return { direction, deltaX, deltaY, distance, duration, velocity };
    },

    cancel() {
      startPoint = null;
    },
  };
}

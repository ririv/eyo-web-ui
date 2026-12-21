export type DragAxis = 'x' | 'y' | 'both';

export type DragPoint = Readonly<{
  x: number;
  y: number;
  time: number;
}>;

export type DragDetail = Readonly<{
  deltaX: number;
  deltaY: number;
  distance: number;
  duration: number;
}>;

/** 松手时的结果：在位移之外带上松手前的速度（px/ms），用来区分「甩出去」和「慢慢拖到位」。 */
export type DragReleaseDetail = DragDetail &
  Readonly<{
    velocityX: number;
    velocityY: number;
  }>;

/**
 * 速度只看松手前这段时间。
 * 用整段平均会被起步时的慢拖拉低：先慢慢拖一段再甩出去，平均下来仍然像是在慢拖。
 */
const VELOCITY_WINDOW_MS = 100;

function applyAxis(axis: DragAxis, deltaX: number, deltaY: number) {
  return {
    deltaX: axis === 'y' ? 0 : deltaX,
    deltaY: axis === 'x' ? 0 : deltaY,
  };
}

export function createDragTracker(axis: DragAxis = 'both') {
  let startPoint: DragPoint | null = null;
  /** 最近的采样点。第一个是测速窗口开始前的最后一点，作为测速基准。 */
  let samples: DragPoint[] = [];

  function record(point: DragPoint) {
    samples.push(point);
    while (samples.length > 2 && point.time - samples[1].time >= VELOCITY_WINDOW_MS) {
      samples.shift();
    }
  }

  function velocity(point: DragPoint) {
    const reference = samples[0] ?? point;
    const elapsed = point.time - reference.time;
    if (elapsed <= 0) return { velocityX: 0, velocityY: 0 };
    const { deltaX, deltaY } = applyAxis(axis, point.x - reference.x, point.y - reference.y);
    return { velocityX: deltaX / elapsed, velocityY: deltaY / elapsed };
  }

  function detail(point: DragPoint): DragDetail | null {
    if (!startPoint) return null;
    const { deltaX, deltaY } = applyAxis(axis, point.x - startPoint.x, point.y - startPoint.y);
    return {
      deltaX,
      deltaY,
      distance: Math.hypot(deltaX, deltaY),
      duration: Math.max(0, point.time - startPoint.time),
    };
  }

  return {
    start(point: DragPoint) {
      startPoint = point;
      samples = [point];
    },
    move(point: DragPoint) {
      const result = detail(point);
      if (result) record(point);
      return result;
    },
    end(point: DragPoint): DragReleaseDetail | null {
      const result = detail(point);
      if (result) record(point);
      const release = result ? { ...result, ...velocity(point) } : null;
      startPoint = null;
      samples = [];
      return release;
    },
    cancel() {
      startPoint = null;
      samples = [];
    },
  };
}

export type KeyboardCurve =
  | { kind: 'bezier'; points: [number, number, number, number] }
  | { kind: 'spring'; mass: number; stiffness: number; damping: number; velocity: number; seconds: number; overdamping: boolean };

// 求解相对单位行程的弹簧响应。临界阻尼附近避免用两个相近的根相减。
function springResponse(timing: Extract<KeyboardCurve, { kind: 'spring' }>) {
  const { mass, stiffness, damping, velocity } = timing;
  // UIKit 禁止过阻尼时，按临界阻尼限制系数。
  const a = Math.min(damping / (2 * mass), timing.overdamping ? Infinity : Math.sqrt(stiffness / mass));
  const difference = a * a - stiffness / mass;
  const delta = timing.overdamping ? difference : Math.min(0, difference);
  const w = Math.sqrt(Math.abs(delta));
  function position(t: number) {
    const v = a - velocity;
    if (w < 0.001) return 1 - (1 + v * t) * Math.exp(-a * t);
    if (delta < 0) return 1 - Math.exp(-a * t) * (Math.cos(w * t) + v / w * Math.sin(w * t));
    return 1 - ((1 + v / w) * Math.exp((w - a) * t) + (1 - v / w) * Math.exp((-w - a) * t)) / 2;
  }
  // 用完整的 UIKit 动画时长定形，不把网页剩余时间误当作弹簧的采样区间。
  const end = position(timing.seconds);
  return (fraction: number) => position(timing.seconds * fraction) / end;
}

function bezier(curve: Extract<KeyboardCurve, { kind: 'bezier' }>, t: number) {
  const [x1, y1, x2, y2] = curve.points;
  const cubic = (u: number, a: number, b: number) =>
    3 * u * (1 - u) * ((1 - u) * a + u * b) + u ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (cubic(mid, x1, x2) < t) lo = mid;
    else hi = mid;
  }
  return cubic((lo + hi) / 2, y1, y2);
}

export function sameCurve(a: KeyboardCurve, b: KeyboardCurve) {
  if (a.kind === 'bezier') return b.kind === 'bezier' && a.points.every((p, i) => p === b.points[i]);
  return b.kind === 'spring' && a.mass === b.mass && a.stiffness === b.stiffness
    && a.damping === b.damping && a.velocity === b.velocity && a.seconds === b.seconds
    && a.overdamping === b.overdamping;
}

export function createKeyboardTrack(from: number, to: number, hold: number, curve: KeyboardCurve) {
  // 曲线由当次 UIKit 动画定形，网页播放时长由通知的剩余时间决定。
  // 修正行程依赖单调的剩余比例，弹簧越过终点后不再反向运动。
  const shape = curve.kind === 'spring' ? springResponse(curve) : (t: number) => bezier(curve, t);
  const steps = 64;
  let prior = 0;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const offset = (i / steps) ** 2;
    const fraction = i === 0 ? 0 : i === steps ? 1 : Math.min(1, Math.max(prior, shape(offset)));
    prior = fraction;
    return {
      offset: offset === 1 ? 1 : hold + (1 - hold) * offset,
      fraction,
      y: offset === 1 ? to : from + (to - from) * fraction,
    };
  });
  // 静止段也属于同一组合成关键帧，不能等到键盘已经移动再由 JS 启动。
  if (hold > 0) points.unshift({ offset: 0, fraction: 0, y: from });
  function frames() {
    return points.map(({ offset, y }) => ({ offset, transform: `translateY(${y}px)` }));
  }
  return {
    frames,
    retarget(elapsed: number, target: number) {
      // 在当前插值处插入锚点，避免改写终点后按新行程瞬移。只把新增距离
      // 分配到原弹簧剩余的采样点，平方权重让修正从零速度接入，不重置进度。
      const index = points.findIndex(point => point.offset >= elapsed);
      let anchor = points[index];
      if (anchor.offset > elapsed) {
        const prior = points[index - 1];
        const ratio = (elapsed - prior.offset) / (anchor.offset - prior.offset);
        anchor = {
          offset: elapsed,
          fraction: prior.fraction + (anchor.fraction - prior.fraction) * ratio,
          y: prior.y + (anchor.y - prior.y) * ratio,
        };
        points.splice(index, 0, anchor);
      }
      const last = points.at(-1)!;
      const delta = target - last.y;
      for (const point of points) {
        if (point.offset <= anchor.offset) continue;
        const remaining = anchor.fraction === 1
          ? (point.offset - anchor.offset) / (1 - anchor.offset)
          : (point.fraction - anchor.fraction) / (1 - anchor.fraction);
        point.y += delta * remaining ** 2;
      }
      last.y = target;
      return frames();
    },
  };
}

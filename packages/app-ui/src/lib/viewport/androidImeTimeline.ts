export type ImeTiming = { type: 'measured' } | {
  type: 'timed';
  startTime: number;
  duration: number;
  insets: readonly number[];
};

export type ImeCurve = {
  bottom: number;
  targetBottom: number;
  safeBottom: number;
  viewportHeight: number;
  startedAtMs: number;
  durationMs: number;
  samples: readonly number[];
};

/** 系统的采样点等时间分布。先按物理遮挡插值，再扣导航栏，起止不能重复扣安全区。 */
export function imeTimeline(curve: ImeCurve, previous: ImeTiming): Extract<ImeTiming, { type: 'timed' }> {
  const { targetBottom, safeBottom, durationMs, startedAtMs, samples, viewportHeight } = curve;
  if (!Number.isFinite(durationMs) || durationMs <= 0 || !Number.isFinite(startedAtMs) ||
      !Number.isFinite(targetBottom) || targetBottom < 0 || samples.length < 2 ||
      samples[0] !== 0 || samples.at(-1) !== 1 || samples.some(x => !Number.isFinite(x) || x < 0 || x > 1)) {
    throw new Error('宿主 IME 动画参数无效');
  }
  // Android 传的是整段时长，不是 iOS 通知中的剩余时长。只在收到时用同源的
  // 墙上时间扣掉传输耗时；之后让浏览器动画和本地采样共用同一个单调时钟起点。
  const elapsed = Math.max(0, Math.min(durationMs, Date.now() - startedAtMs));
  const startTime = performance.now() - elapsed;
  // 快速反向时系统给出的起点可能是上一段本来要到达的终点。
  // 同一时间轴上取交接位置，不能把还没走完的几十像素一次补齐。
  let bottom = curve.bottom;
  if (previous.type === 'timed' && startTime < previous.startTime + previous.duration) {
    const fraction = Math.max(0, (startTime - previous.startTime) / previous.duration);
    const inset = timelineInset(previous.insets, fraction);
    // 旧样本已经扣过导航栏；还原到底边坐标再插值，避免反向时重复扣除安全区。
    bottom = inset > 0 ? safeBottom + inset : 0;
  }
  return {
    type: 'timed', startTime, duration: durationMs,
    insets: samples.map(x => Math.min(viewportHeight, Math.max(0, bottom * (1 - x) + targetBottom * x - safeBottom))),
  };
}

export function timelineInset(insets: readonly number[], fraction: number) {
  const position = fraction * (insets.length - 1);
  const index = Math.min(Math.floor(position), insets.length - 2);
  return insets[index] + (insets[index + 1] - insets[index]) * (position - index);
}

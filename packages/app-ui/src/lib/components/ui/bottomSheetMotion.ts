export function resolveSheetDragExit(height: number, offset: number, velocity: number) {
  const end = Math.max(height + 16, offset);
  const remaining = end - offset;
  if (remaining === 0) return { end, duration: 0, easing: 'linear' };

  const speed = Math.max(0, velocity);
  const duration = Math.min(320, Math.max(100, 70 + remaining / (2.2 + speed)));
  // x 控制点保持线性；首个 y 控制点沿用松手速度，末端速度收为零。
  const initialSlope = Math.min(3, speed * duration / remaining);
  return { end, duration, easing: `cubic-bezier(0.333333, ${initialSlope / 3}, 0.666667, 1)` };
}

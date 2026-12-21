import type { TransitionConfig } from 'svelte/transition';

export type DropOutOptions = {
  /** 设为 0 可跳过动效，例如用户开启了减少动态效果。 */
  durationMs?: number;
  /** 正数向右偏移，负数向左偏移。 */
  sidewaysPx?: number;
  tiltDegrees?: number;
};

const EXIT_CLEARANCE_PX = 32;

/**
 * 配合 Svelte 的 `out:` 使用。元素先倾斜，再加速下落，不缩放或淡出。
 * 只占用离场节点的 transform；脱离布局、堆叠顺序和裁切边界由调用方决定。
 */
export function dropOut(
  node: Element,
  { durationMs = 260, sidewaysPx = 20, tiltDegrees = 9 }: DropOutOptions = {},
): TransitionConfig {
  if (durationMs === 0) return { duration: 0 };
  const { width, height } = node.getBoundingClientRect();
  const tiltedTopOverhang = (width * Math.abs(Math.sin((tiltDegrees * Math.PI) / 180))) / 2;
  const fallDistance = height + tiltedTopOverhang + EXIT_CLEARANCE_PX;
  return {
    duration: durationMs,
    css: (_remaining, progress) => {
      const sideways = sidewaysPx * progress;
      const down = fallDistance * progress * (0.12 + 0.88 * progress);
      const tilt = tiltDegrees * (1 - (1 - progress) ** 2);
      return `transform: translate3d(${sideways}px, ${down}px, 0) rotate(${tilt}deg);`;
    },
  };
}

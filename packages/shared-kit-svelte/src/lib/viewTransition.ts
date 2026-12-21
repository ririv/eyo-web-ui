import { cubicOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

export type ViewTransitionDirection = 'forward' | 'backward' | 'none';
export type ViewTransitionLayout = 'stacked' | 'split';

export type ViewTransitionOptions = {
  direction: ViewTransitionDirection;
  layout: ViewTransitionLayout;
  durationMs: number;
  /** 已由调用方管理定位的浮层可以关闭自动脱离布局。 */
  detach?: boolean;
  /** 页面共用静止背景时，裁掉后景页面与前景页面重叠的部分。 */
  clipOverlap?: boolean;
  /** 固定的层级、定位和边缘阴影也可以由宿主设置。 */
  layerStyles?: 'external';
};

/** 栈式导航中，离场页面只反向移动一小段。 */
const LEAVE_SHIFT_RATIO = 0.3;

function slidePosition(
  direction: Exclude<ViewTransitionDirection, 'none'>,
  role: 'enter' | 'leave',
): { offsetPercent: number; zIndex: number } {
  if (direction === 'forward') {
    return role === 'enter'
      ? { offsetPercent: 100, zIndex: 2 }
      : { offsetPercent: -100 * LEAVE_SHIFT_RATIO, zIndex: 1 };
  }
  return role === 'enter'
    ? { offsetPercent: -100 * LEAVE_SHIFT_RATIO, zIndex: 1 }
    : { offsetPercent: 100, zIndex: 2 };
}

function build(
  role: 'enter' | 'leave',
  { direction, layout, durationMs, detach = true, clipOverlap = false, layerStyles }: ViewTransitionOptions,
): TransitionConfig {
  const positioning = !detach
    ? ''
    : role === 'leave'
      ? 'position: absolute; inset: 0;'
      : 'position: relative;';

  if (direction === 'none' || layout === 'split') {
    return {
      duration: durationMs,
      easing: cubicOut,
      // 两个视图同时交叉淡入会把文字叠在一起；淡出结束后才开始淡入。
      css: (t) =>
        `${positioning} z-index: ${role === 'leave' ? 1 : 2}; opacity: ${Math.max(0, 2 * t - 1)};`,
    };
  }

  const { offsetPercent, zIndex } = slidePosition(direction, role);
  return {
    duration: durationMs,
    easing: cubicOut,
    css: (t) => {
      const shift = (1 - t) * offsetPercent;
      const front = Math.abs(offsetPercent) >= 100;
      const opacity = front ? 1 : 0.6 + 0.4 * t;
      // 推入的上层页面左缘带一道由宿主主题定义的边缘阴影，让两页分界清晰。
      const edge = front ? ' box-shadow: var(--view-transition-edge-shadow, none);' : '';
      // 两层的位移差就是重叠宽度：前景移动整页，后景只移动一小段。
      const overlap = (1 - t) * (1 - LEAVE_SHIFT_RATIO) * 100;
      const clip = clipOverlap && !front ? ` clip-path: inset(0 ${overlap}% 0 0);` : '';
      const transform = `transform: translate3d(${shift}%, 0, 0);`;
      if (layerStyles === 'external') {
        return front ? transform : `${transform} opacity: ${opacity};${clip}`;
      }
      return `${positioning} z-index: ${zIndex}; ${transform} opacity: ${opacity};${clip}${edge}`;
    },
  };
}

/** 与 Svelte 的 `in:` 指令配合使用。 */
export function viewEnter(_node: Element, options: ViewTransitionOptions): TransitionConfig {
  return build('enter', options);
}

/** 与 Svelte 的 `out:` 指令配合使用。 */
export function viewLeave(_node: Element, options: ViewTransitionOptions): TransitionConfig {
  return build('leave', options);
}

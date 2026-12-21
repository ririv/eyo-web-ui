import { cubicOut } from 'svelte/easing';
import { prefersReducedMotion } from 'svelte/motion';
import { fade, slide } from 'svelte/transition';

/** 侧栏辅助行以同一节奏展开、收起，避免列表位置突然跳变。 */
export function sidebarReveal(node: HTMLElement) {
  const options = {
    duration: prefersReducedMotion.current ? 0 : 200,
    easing: cubicOut,
  };
  const height = slide(node, options);
  const opacity = fade(node, options);
  return {
    ...height,
    // slide 默认在展开初期就完全显现；覆盖为全程淡入淡出，避免文字在极小高度里突然闪出。
    css: (t: number, u: number) => `${height.css?.(t, u) ?? ''};${opacity.css?.(t, u) ?? ''}`,
  };
}

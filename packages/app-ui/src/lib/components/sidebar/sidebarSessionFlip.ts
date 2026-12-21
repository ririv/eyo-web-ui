import { flip, type AnimationConfig, type FlipParams } from 'svelte/animate';

/** 会话行上次在列表内的布局位置；offsetTop 不受外层位移和 transform 影响。 */
const lastOffsets = new WeakMap<HTMLElement, number>();

/** 记录行挂载时的列表内位置，作为之后判断重排的起点。 */
export function trackSessionOffset(node: HTMLElement) {
  lastOffsets.set(node, node.offsetTop);
}

/**
 * 只为列表内部重排做 FLIP。
 * Svelte 先同步测量起点、在微任务里测终点；若期间上方辅助行开始展开，
 * 两次测量会混入外层位移，导致行先被推下再回弹。
 */
export function sessionFlip(
  node: HTMLElement,
  rects: { from: DOMRect; to: DOMRect },
  params: FlipParams = {},
): AnimationConfig {
  const previous = lastOffsets.get(node);
  const current = node.offsetTop;
  lastOffsets.set(node, current);
  if (previous === current) return { duration: 0 };
  return flip(node, rects, params);
}

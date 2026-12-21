import type { TransitionConfig } from 'svelte/transition';
import { cubicOut } from 'svelte/easing';

export type TabContentDirection = 'forward' | 'backward' | 'none';

export function tabContentDirection<Key>(order: readonly Key[], from: Key, to: Key): TabContentDirection {
  const source = order.indexOf(from);
  const destination = order.indexOf(to);
  if (source < 0 || destination < 0 || source === destination) return 'none';
  return destination > source ? 'forward' : 'backward';
}

/** Moves incoming content without a blank phase or a second layer of text. */
export function tabContentEnter(
  direction: TabContentDirection,
  duration: number,
): TransitionConfig {
  if (direction === 'none' || duration === 0) return { duration: 0 };
  const offset = direction === 'forward' ? 16 : -16;
  return {
    duration,
    easing: cubicOut,
    // 内容切换时就保持可读，避免完整淡出再淡入造成一拍空白。
    css: (t) => `opacity: ${0.86 + 0.14 * t}; transform: translate3d(${(1 - t) * offset}px, 0, 0);`,
  };
}

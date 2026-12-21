import { onDestroy, tick } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { animateComposerHeight, COMPOSER_HEIGHT_EPSILON } from './composerHeightMotion';

/** Animate the history-edit controls and editor as one layout region. */
export function createComposerHistoryEditResize() {
  let animation: Animation | null = null;
  let pending: { node: HTMLElement } | null = null;

  function cancel() {
    pending = null;
    animation?.cancel();
    animation = null;
  }

  onDestroy(cancel);

  function schedule(node: HTMLElement, content: HTMLElement) {
    if (prefersReducedMotion.current) {
      cancel();
      return;
    }
    // 改写输入与切换模式发生在同一次更新，只测一次起点。
    if (pending?.node === node) return;
    const from = node.getBoundingClientRect().height;
    cancel();
    const request = { node };
    pending = request;

    void tick().then(() => {
      if (pending !== request) return;
      pending = null;
      if (!node.isConnected || !content.isConnected || prefersReducedMotion.current) return;
      const to = content.getBoundingClientRect().height;
      if (Math.abs(to - from) < COMPOSER_HEIGHT_EPSILON) return;
      const next = animateComposerHeight(node, from, to, 180);
      animation = next;
      next.onfinish = () => {
        if (animation === next) animation = null;
      };
    });
  }

  return { schedule, cancel, isActive: () => pending !== null || animation !== null };
}

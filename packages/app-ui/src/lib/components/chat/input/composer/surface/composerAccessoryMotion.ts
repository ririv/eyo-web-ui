import { animateComposerHeight, COMPOSER_HEIGHT_EPSILON } from './composerHeightMotion';

/** Animate only the accessory slot above the editor; the editor always lays out immediately. */
export function observeComposerAccessoryMotion(
  content: HTMLElement,
  region: HTMLElement,
  isSuppressed: () => boolean,
) {
  let previous: { width: number; height: number } | undefined;
  let animation: Animation | undefined;

  function cancel() {
    animation?.cancel();
    animation = undefined;
  }

  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const { inlineSize: width, blockSize: height } = entry.borderBoxSize[0];
    const before = previous;
    previous = { width, height };
    if (!before) return;
    if (width !== before.width || isSuppressed()) {
      cancel();
      return;
    }
    if (Math.abs(height - before.height) < COMPOSER_HEIGHT_EPSILON) return;

    const from = animation ? region.getBoundingClientRect().height : before.height;
    cancel();
    if (Math.abs(height - from) < COMPOSER_HEIGHT_EPSILON) return;
    const next = animateComposerHeight(region, from, height, height < from ? 120 : 150);
    animation = next;
    next.onfinish = () => { if (animation === next) animation = undefined; };
  });
  observer.observe(content, { box: 'border-box' });

  return {
    cancel,
    destroy() {
      observer.disconnect();
      cancel();
    },
  };
}

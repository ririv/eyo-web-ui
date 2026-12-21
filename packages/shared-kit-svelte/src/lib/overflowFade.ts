export const OverflowHint = {
  None: 'none',
  Start: 'start',
  End: 'end',
  Both: 'both',
} as const;

export type OverflowHint = (typeof OverflowHint)[keyof typeof OverflowHint];

/** x：左右两侧；y：上下两侧。 */
export type OverflowAxis = 'x' | 'y';

const START_FADE =
  'transparent 0, rgb(0 0 0 / 16%) 6.5px, rgb(0 0 0 / 50%) 13px, rgb(0 0 0 / 84%) 19.5px, black 26px';
const END_FADE =
  'black calc(100% - 26px), rgb(0 0 0 / 84%) calc(100% - 19.5px), rgb(0 0 0 / 50%) calc(100% - 13px), rgb(0 0 0 / 16%) calc(100% - 6.5px), transparent 100%';

const MASK_STOPS: Readonly<Record<Exclude<OverflowHint, 'none'>, string>> = Object.freeze({
  [OverflowHint.Start]: `${START_FADE}, black 100%`,
  [OverflowHint.End]: `black 0, ${END_FADE}`,
  [OverflowHint.Both]: `${START_FADE}, ${END_FADE}`,
});

export function overflowMaskImage(hint: OverflowHint, axis: OverflowAxis = 'x'): string {
  if (hint === OverflowHint.None) return 'none';
  return `linear-gradient(${axis === 'x' ? 'to right' : 'to bottom'}, ${MASK_STOPS[hint]})`;
}

/** 判断沿指定方向哪一侧还有没滚到的内容。 */
export function getOverflowHint(
  element: HTMLElement | null,
  axis: OverflowAxis = 'x',
  disabled = false,
): OverflowHint {
  if (!element || disabled) return OverflowHint.None;

  const offset = axis === 'x' ? element.scrollLeft : element.scrollTop;
  const maxOffset =
    axis === 'x'
      ? element.scrollWidth - element.clientWidth
      : element.scrollHeight - element.clientHeight;
  if (maxOffset <= 1) return OverflowHint.None;

  const hasContentAtStart = offset > 1;
  const hasContentAtEnd = offset < maxOffset - 1;

  if (hasContentAtStart && hasContentAtEnd) return OverflowHint.Both;
  if (hasContentAtStart) return OverflowHint.Start;
  return OverflowHint.End;
}

export interface OverflowFadeOptions {
  /** 渐隐方向，默认横向。 */
  axis?: OverflowAxis;
  /** 可选的内容子容器，用于监听内部子元素尺寸变化。 */
  content?: HTMLElement | null;
  disabled?: boolean;
  /** 溢出状态变化时通知调用方（例如按需显示展开按钮）。 */
  onOverflowChange?: (overflowing: boolean) => void;
}

/**
 * 自托管的溢出渐隐 action：自动监听 scroll、尺寸与子节点变化，
 * 只淡出元素自身像素，让背后的真实表面保持可见，不叠加颜色。
 */
export function overflowFade(
  element: HTMLElement,
  initialOptions: OverflowFadeOptions = {},
): { update(options?: OverflowFadeOptions): void; destroy(): void } {
  let options = initialOptions;
  let observedContent: HTMLElement | null = null;
  let lastOverflowing: boolean | undefined;
  let lastMask: string | undefined;

  function refresh() {
    const axis = options.axis ?? 'x';
    const hint = getOverflowHint(element, axis, Boolean(options.disabled));
    const mask = overflowMaskImage(hint, axis);
    if (mask !== lastMask) {
      lastMask = mask;
      element.style.setProperty('-webkit-mask-image', mask);
      element.style.maskImage = mask;
    }
    const overflowing = hint !== OverflowHint.None;
    if (overflowing !== lastOverflowing) {
      lastOverflowing = overflowing;
      options.onOverflowChange?.(overflowing);
    }
  }

  refresh();
  element.addEventListener('scroll', refresh, { passive: true });
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refresh) : null;
  resizeObserver?.observe(element);

  const mutationObserver =
    typeof MutationObserver !== 'undefined' ? new MutationObserver(refresh) : null;
  mutationObserver?.observe(element, { childList: true, subtree: true, characterData: true });

  function syncObservedContent(nextContent: HTMLElement | null | undefined) {
    const target = nextContent ?? null;
    if (target === observedContent) return;
    if (observedContent) resizeObserver?.unobserve(observedContent);
    observedContent = target;
    if (observedContent) resizeObserver?.observe(observedContent);
  }

  syncObservedContent(options.content);

  return {
    update(nextOptions: OverflowFadeOptions = {}) {
      options = nextOptions;
      syncObservedContent(options.content);
      refresh();
    },
    destroy() {
      element.removeEventListener('scroll', refresh);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      element.style.removeProperty('-webkit-mask-image');
      element.style.removeProperty('mask-image');
    },
  };
}

const WIDTH_EPSILON = 0.5;

/** Animates intrinsic width without scaling text or letting the incoming label push the next control instantly. */
export function observeComposerToolbarWidth(content: HTMLElement, region: HTMLElement) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const initialInlineSize = region.style.inlineSize;
  let previous: { width: number; viewportWidth: number } | undefined;
  let animation: Animation | undefined;

  function cancel() {
    animation?.cancel();
    animation = undefined;
  }

  const observer = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const width = entry.borderBoxSize[0].inlineSize;
    const viewportWidth = window.innerWidth;
    const before = previous;
    previous = { width, viewportWidth };
    if (!before || reducedMotion.matches || before.viewportWidth !== viewportWidth) {
      cancel();
      region.style.inlineSize = `${width}px`;
      return;
    }
    if (Math.abs(before.width - width) < WIDTH_EPSILON) return;

    // 连续切换时从屏幕上已经显示的宽度接续，不先跳到上一次的终点。
    const from = animation ? region.getBoundingClientRect().width : before.width;
    cancel();
    // 外层在观察回调前仍保留旧宽度，同时提交新基准和过渡，避免先露出新终点。
    region.style.inlineSize = `${width}px`;
    if (Math.abs(from - width) < WIDTH_EPSILON) return;
    const next = region.animate(
      [{ inlineSize: `${from}px`, overflow: 'clip' }, { inlineSize: `${width}px`, overflow: 'clip' }],
      { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
    );
    animation = next;
    next.onfinish = () => { if (animation === next) animation = undefined; };
  });
  observer.observe(content, { box: 'border-box' });
  reducedMotion.addEventListener('change', cancel);

  return () => {
    observer.disconnect();
    reducedMotion.removeEventListener('change', cancel);
    cancel();
    region.style.inlineSize = initialInlineSize;
  };
}

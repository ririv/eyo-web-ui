export interface AgentViewportInputRegion {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface AgentViewportRegionRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface AgentViewportRegionReporter {
  refresh(): void;
  destroy(): void;
}

function rounded(value: number): number {
  return Math.round(value * 100_000) / 100_000;
}

/** 将 Web 布局矩形转换为宿主视口中的归一化交互区域。 */
export function normalizeAgentViewportInputRegions(
  rects: AgentViewportRegionRect[],
  viewportWidth: number,
  viewportHeight: number,
): AgentViewportInputRegion[] {
  if (viewportWidth <= 0 || viewportHeight <= 0) return [];
  return rects.flatMap((rect) => {
    const left = Math.max(0, Math.min(viewportWidth, rect.left));
    const top = Math.max(0, Math.min(viewportHeight, rect.top));
    const right = Math.max(0, Math.min(viewportWidth, rect.right));
    const bottom = Math.max(0, Math.min(viewportHeight, rect.bottom));
    if (left >= right || top >= bottom) return [];
    return [
      {
        left: rounded(left / viewportWidth),
        top: rounded(top / viewportHeight),
        right: rounded(right / viewportWidth),
        bottom: rounded(bottom / viewportHeight),
      },
    ];
  });
}

/** 只上报实际可交互的可见部分，收起抽屉内保留挂载的内容不能挡住原生副屏。 */
export function collectAgentViewportInputRects(root: HTMLElement): AgentViewportRegionRect[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-agent-hit-region]')).flatMap(
    (element) => {
      if (getComputedStyle(element).pointerEvents === 'none') return [];
      const rect = element.getBoundingClientRect();
      const visible = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      for (
        let ancestor: HTMLElement | null = element;
        ancestor;
        ancestor = ancestor.parentElement
      ) {
        const style = getComputedStyle(ancestor);
        if (
          ancestor.hasAttribute('inert') ||
          ancestor.hidden ||
          style.display === 'none' ||
          style.visibility === 'hidden'
        )
          return [];
        const clip = ancestor.getBoundingClientRect();
        if (ancestor !== element) {
          if (['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowX)) {
            visible.left = Math.max(visible.left, clip.left);
            visible.right = Math.min(visible.right, clip.right);
          }
          if (['hidden', 'clip', 'auto', 'scroll'].includes(style.overflowY)) {
            visible.top = Math.max(visible.top, clip.top);
            visible.bottom = Math.min(visible.bottom, clip.bottom);
          }
        }
        if (ancestor === root) break;
      }
      return visible.left < visible.right && visible.top < visible.bottom ? [visible] : [];
    },
  );
}

export function installAgentViewportRegionReporter(
  root: HTMLElement,
  onRegionsChanged: (regions: AgentViewportInputRegion[]) => void,
): AgentViewportRegionReporter {
  const observedElements = new Set<Element>();
  let frame: number | null = null;
  let lastPayload = '';

  const publish = () => {
    frame = null;
    const regions = normalizeAgentViewportInputRegions(
      collectAgentViewportInputRects(root),
      window.innerWidth,
      window.innerHeight,
    );
    const payload = JSON.stringify(regions);
    if (payload === lastPayload) return;
    lastPayload = payload;
    onRegionsChanged(regions);
  };

  const schedule = () => {
    if (frame !== null) return;
    frame = requestAnimationFrame(publish);
  };

  const resizeObserver = new ResizeObserver(schedule);
  const refreshObservedElements = () => {
    const currentElements = new Set<Element>([
      root,
      ...root.querySelectorAll('[data-agent-hit-region]'),
    ]);
    for (const element of Array.from(currentElements)) {
      for (
        let ancestor = element.parentElement;
        ancestor && root.contains(ancestor);
        ancestor = ancestor.parentElement
      ) {
        currentElements.add(ancestor);
        if (ancestor === root) break;
      }
    }
    for (const element of observedElements) {
      if (currentElements.has(element)) continue;
      resizeObserver.unobserve(element);
      observedElements.delete(element);
    }
    for (const element of currentElements) {
      if (observedElements.has(element)) continue;
      resizeObserver.observe(element);
      observedElements.add(element);
    }
    schedule();
  };
  const mutationObserver = new MutationObserver(refreshObservedElements);
  mutationObserver.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'inert', 'hidden'],
  });
  window.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('scroll', schedule);
  refreshObservedElements();

  return {
    refresh: refreshObservedElements,
    destroy() {
      if (frame !== null) cancelAnimationFrame(frame);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
    },
  };
}

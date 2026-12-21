type IconObserver = {
  observer: IntersectionObserver;
  visible: Map<Element, () => void>;
};

let shared: IconObserver | undefined;

/** All inline icons share a viewport observer and stop observing after the first visible sample. */
export function observeSiteIcon(node: HTMLElement, onVisible: () => void) {
  if (!shared) {
    const visible = new Map<Element, () => void>();
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting, intersectionRect } of entries) {
        if (isIntersecting && intersectionRect.width > 0 && intersectionRect.height > 0) {
          visible.get(target)?.();
        }
      }
    });
    shared = { observer, visible };
  }
  const scope = shared;

  function stop() {
    if (!scope.visible.delete(node)) return;
    scope.observer.unobserve(node);
    if (scope.visible.size === 0) {
      scope.observer.disconnect();
      shared = undefined;
    }
  }

  scope.visible.set(node, () => {
    stop();
    onVisible();
  });
  scope.observer.observe(node);
  return { destroy: stop };
}

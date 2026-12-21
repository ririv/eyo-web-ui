const REVEAL_MS = 170;

/** Animates restored ink without changing the document or adding a scene layer. */
export function createSketchInkReveal(draw: () => void) {
  type SetOpacity = (value: number) => void;
  let pending: { frame: number; targets: readonly SetOpacity[] } | null = null;

  function finish() {
    if (!pending) return;
    cancelAnimationFrame(pending.frame);
    for (const setOpacity of pending.targets) setOpacity(1);
    pending = null;
  }

  function start(targets: readonly SetOpacity[]) {
    if (targets.length === 0) return;
    for (const setOpacity of targets) setOpacity(0);
    const from = performance.now();
    function advance(now: number) {
      const progress = Math.min(1, Math.max(0, (now - from) / REVEAL_MS));
      const opacity = 1 - (1 - progress) ** 2;
      for (const setOpacity of targets) setOpacity(opacity);
      draw();
      pending = progress < 1 ? { frame: requestAnimationFrame(advance), targets } : null;
    }
    pending = { frame: requestAnimationFrame(advance), targets };
  }

  return { start, finish };
}

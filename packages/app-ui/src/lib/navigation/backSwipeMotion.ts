const SETTLE_MS = 180;
const EASE_OUT = 'cubic-bezier(0.2, 0.75, 0.25, 1)';

type Layer = { node: HTMLElement; translate: (distance: number) => number };
type DrawState = { type: 'mounting' | 'ready' } | { type: 'queued'; frame: number };

function readLayers(stack: HTMLElement, width: number): Layer[] {
  const front = stack.querySelector<HTMLElement>(':scope > [data-back-swipe-layer="front"]');
  const mask = stack.querySelector<HTMLElement>(':scope > [data-back-swipe-layer="back"]');
  const page = mask?.querySelector<HTMLElement>(':scope > [data-back-swipe-content]');
  if (!front || !mask || !page) return [];
  const layers: Layer[] = [
    { node: front, translate: (distance) => distance },
    // 裁切容器和内容反向等距移动，后页文字仍固定在原位。
    { node: mask, translate: (distance) => distance - width },
    { node: page, translate: (distance) => width - distance },
  ];
  const materialMask = stack.querySelector<HTMLElement>(':scope > [data-back-swipe-material]');
  const material = materialMask?.querySelector<HTMLElement>(':scope > [data-navigation-page-material]');
  if (materialMask && material) {
    layers.push(
      { node: materialMask, translate: (distance) => distance },
      { node: material, translate: (distance) => -distance },
    );
  }
  return layers;
}

export function createBackSwipeMotion(stack: HTMLElement, width: number, mounted: Promise<void>) {
  let distance = 0;
  let layers: Layer[] | undefined;
  let drawState: DrawState = { type: 'mounting' };
  let animations: Animation[] = [];
  let disposed = false;
  let destination: { distance: number; done: () => void } | undefined;

  const translate = (layer: Layer, offset: number) => `${layer.translate(offset)}px 0`;

  function draw() {
    drawState = { type: 'ready' };
    layers ??= readLayers(stack, width);
    for (const layer of layers) layer.node.style.translate = translate(layer, distance);
    const final = destination;
    if (!final) return;
    if (!layers.length || final.distance === distance) {
      final.done();
      return;
    }
    animations = layers.map((layer) =>
      layer.node.animate(
        [{ translate: translate(layer, distance) }, { translate: translate(layer, final.distance) }],
        { duration: SETTLE_MS, easing: EASE_OUT, fill: 'both' },
      ),
    );
    void Promise.all(animations.map((animation) => animation.finished)).then(
      () => { if (!disposed) final.done(); },
      () => { /* 中途被取消，由交互的清理入口收尾。 */ },
    );
  }

  function drawNextFrame() {
    if (drawState.type === 'ready') drawState = { type: 'queued', frame: requestAnimationFrame(draw) };
  }

  // 首次触摸位移在预览节点挂载后马上写入，不再等一轮 rAF。
  // 后续移动仍按显示帧合并，松手的动画也沿用原有调度。
  void mounted.then(() => { if (!disposed) draw(); });

  return {
    move(offset: number) {
      if (disposed || destination) return;
      distance = Math.min(width, Math.max(0, offset));
      drawNextFrame();
    },
    settle(commit: boolean, done: () => void) {
      if (disposed || destination) return;
      destination = { distance: commit ? width : 0, done };
      drawNextFrame();
    },
    dispose() {
      disposed = true;
      if (drawState.type === 'queued') cancelAnimationFrame(drawState.frame);
      for (const animation of animations) animation.cancel();
      for (const layer of layers ?? []) layer.node.style.removeProperty('translate');
    },
  };
}

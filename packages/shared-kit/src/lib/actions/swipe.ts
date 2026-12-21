import {
  createSwipeRecognizer,
  type SwipeDirection,
  type SwipeGestureDetail,
} from '../gestures/swipe';

export type SwipePointerType = 'mouse' | 'touch' | 'pen';

export type SwipeDetail = SwipeGestureDetail &
  Readonly<{
    pointerType: SwipePointerType;
  }>;

export type SwipeOptions = Readonly<{
  enabled?: boolean;
  threshold?: number;
  direction?: SwipeDirection | readonly SwipeDirection[];
  maxDuration?: number;
  pointerTypes?: readonly SwipePointerType[];
  onSwipe: (detail: SwipeDetail) => void;
}>;

function resolvePointerType(value: string): SwipePointerType | null {
  return value === 'mouse' || value === 'touch' || value === 'pen' ? value : null;
}

export function swipe(node: HTMLElement, params: SwipeOptions) {
  let options = params;
  let pointerId: number | null = null;
  let pointerType: SwipePointerType | null = null;
  let recognizer = createSwipeRecognizer(options);

  function reset(event?: PointerEvent) {
    try {
      if (event && node.hasPointerCapture(event.pointerId)) {
        node.releasePointerCapture(event.pointerId);
      }
    } catch {
      // 指针已经消失时释放会抛，这里无需处理。
    }
    pointerId = null;
    pointerType = null;
    recognizer.cancel();
  }

  function handlePointerDown(event: PointerEvent) {
    if (options.enabled === false || !event.isPrimary || event.button !== 0 || pointerId !== null)
      return;
    const nextPointerType = resolvePointerType(event.pointerType);
    const pointerTypes = options.pointerTypes ?? ['touch', 'pen'];
    if (!nextPointerType || !pointerTypes.includes(nextPointerType)) return;

    pointerId = event.pointerId;
    pointerType = nextPointerType;
    recognizer.start({ x: event.clientX, y: event.clientY, time: event.timeStamp });
    // 指针可能已被别处捕获。捕获失败不该中断这次手势：此时 tracker 已经 start，
    // 直接抛出会让后续 move/up 继续工作，但 onStart 永远收不到，状态就此错位。
    try {
      node.setPointerCapture(event.pointerId);
    } catch {
      // 拿不到捕获也能靠 node 自身的 move/up 监听完成大部分场景。
    }
  }

  function handlePointerUp(event: PointerEvent) {
    if (pointerId !== event.pointerId || !pointerType) return;
    const detail = recognizer.end({ x: event.clientX, y: event.clientY, time: event.timeStamp });
    const completedPointerType = pointerType;
    reset(event);
    if (detail) options.onSwipe({ ...detail, pointerType: completedPointerType });
  }

  function handlePointerCancel(event: PointerEvent) {
    if (pointerId === event.pointerId) reset(event);
  }

  function update(nextOptions: SwipeOptions) {
    options = nextOptions;
    recognizer = createSwipeRecognizer(options);
    if (!options.enabled) reset();
  }

  node.addEventListener('pointerdown', handlePointerDown);
  node.addEventListener('pointerup', handlePointerUp);
  node.addEventListener('pointercancel', handlePointerCancel);

  return {
    update,
    destroy() {
      node.removeEventListener('pointerdown', handlePointerDown);
      node.removeEventListener('pointerup', handlePointerUp);
      node.removeEventListener('pointercancel', handlePointerCancel);
      reset();
    },
  };
}

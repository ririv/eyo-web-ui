import {
  createDragTracker,
  type DragAxis,
  type DragDetail,
  type DragReleaseDetail,
} from '../gestures/drag';

export type DragPointerType = 'mouse' | 'touch' | 'pen';

type DragPointerDetail = Readonly<{
  pointerType: DragPointerType;
  x: number;
  y: number;
  preventDefault: () => void;
}>;

export type DragEventDetail = DragDetail & DragPointerDetail;

export type DragReleaseEventDetail = DragReleaseDetail & DragPointerDetail;

export type DragOptions = Readonly<{
  enabled?: boolean;
  axis?: DragAxis;
  pointerTypes?: readonly DragPointerType[];
  /** 在记录起点之前由调用方限定手势命中范围。 */
  canStart?: (event: PointerEvent) => boolean;
  /** 越过阈值时筛选起始方向；拒绝就整次放弃，交给其它手势。 */
  canActivate?: (motion: {
    pointerType: DragPointerType;
    startTarget: EventTarget | null;
    deltaX: number;
    deltaY: number;
  }) => boolean;
  /**
   * 位移超过多少 px 才开始拖拽。默认 0：按下即开始，并立刻捕获指针。
   *
   * 专用把手用默认值即可。挂在还有可点子元素的容器上时要给正数：
   * - 按下后先不捕获，点按照常落到子元素上；
   * - 越过阈值时再看方向，限定了 axis 而位移主要沿另一条轴，这次按压整个让给滚动等原生行为；
   * - 默认以越过阈值的位置为起点，起步不会跳一下；
   * - 拖拽过的这次按压，浏览器补发的 click 会被拦下，不会误触手指下的子元素。
   *
   * 触摸时容器还要配上对应的 touch-action（axis 为 x 时用 pan-y），
   * 否则浏览器会先把这段位移当成自己的平移手势，直接发来 pointercancel。
   */
  slop?: number;
  /** 需要保留起步位移的拖拽，可在确认方向后沿用按下点。 */
  origin?: 'press' | 'activation';
  /** 自定义拖拽确认后接管单指平移；未确认和多指事件仍交给浏览器。 */
  touchScroll?: 'claim-on-drag';
  onStart?: (detail: DragEventDetail) => void;
  onMove?: (detail: DragEventDetail) => void;
  onEnd?: (detail: DragReleaseEventDetail) => void;
  /** 拖拽中途被打断：浏览器接管了指针，或者 enabled 被关掉。 */
  onCancel?: () => void;
}>;

type DragState =
  | { type: 'idle' }
  /** 按下了但还没越过 slop：不捕获指针，也还没通知调用方。 */
  | {
      type: 'pending';
      pointerId: number;
      pointerType: DragPointerType;
      startTarget: EventTarget | null;
      origin: ReturnType<typeof dragPoint>;
    }
  | { type: 'dragging'; pointerId: number; pointerType: DragPointerType };

const ZERO_DETAIL: DragDetail = { deltaX: 0, deltaY: 0, distance: 0, duration: 0 };

function dragPoint(event: PointerEvent) {
  return { x: event.clientX, y: event.clientY, time: event.timeStamp };
}

function resolvePointerType(value: string): DragPointerType | null {
  return value === 'mouse' || value === 'touch' || value === 'pen' ? value : null;
}

/** 越过 slop 那一刻的位移是否主要沿着另一条轴。 */
function isOffAxis(axis: DragAxis, deltaX: number, deltaY: number) {
  if (axis === 'x') return Math.abs(deltaY) > Math.abs(deltaX);
  if (axis === 'y') return Math.abs(deltaX) > Math.abs(deltaY);
  return false;
}

export function drag(node: HTMLElement, params: DragOptions) {
  let options = params;
  let state: DragState = { type: 'idle' };
  let tracker = createDragTracker(options.axis ?? 'both');
  /** 越过 slop 拖过之后，这次按压收尾时浏览器仍可能补发 click，需要拦下。 */
  let suppressClick = false;
  /**
   * 这次按压里是否见过左键按下的 buttons。有些内嵌浏览器转发的鼠标事件 buttons 恒为 0，
   * 只有确认环境会如实上报时，才能拿「左键已松开」当松手信号。
   */
  let buttonsReported = false;

  function eventDetail<Detail extends DragDetail>(
    event: PointerEvent,
    detail: Detail,
    type: DragPointerType,
  ) {
    return {
      ...detail,
      pointerType: type,
      x: event.clientX,
      y: event.clientY,
      preventDefault: () => event.preventDefault(),
    };
  }

  function reset(cancelled = false) {
    if (state.type === 'idle') return;
    const { pointerId } = state;
    const wasDragging = state.type === 'dragging';
    state = { type: 'idle' };
    window.removeEventListener('pointermove', handleWindowPointerMove, true);
    window.removeEventListener('pointerup', handleWindowPointerUp, true);
    node.removeEventListener('touchmove', claimTouchDrag);
    buttonsReported = false;
    tracker.cancel();
    try {
      if (node.hasPointerCapture(pointerId)) node.releasePointerCapture(pointerId);
    } catch {
      // 指针已经消失时释放会抛，这里无需处理。
    }
    if (cancelled && wasDragging) options.onCancel?.();
  }

  function begin(event: PointerEvent, pointerType: DragPointerType, origin = dragPoint(event)) {
    state = { type: 'dragging', pointerId: event.pointerId, pointerType };
    tracker.start(origin);
    // 指针可能已被别处捕获。捕获失败不该中断这次手势：此时 tracker 已经 start，
    // 直接抛出会让后续 move/up 继续工作，但 onStart 永远收不到，状态就此错位。
    try {
      node.setPointerCapture(event.pointerId);
    } catch {
      // 拿不到捕获也能靠 node 自身的 move/up 监听完成大部分场景。
    }
    options.onStart?.(eventDetail(event, ZERO_DETAIL, pointerType));
  }

  function handlePointerDown(event: PointerEvent) {
    // 多指时只认主指针；其余手指按下既不开启新手势，也不打断正在进行的这一次。
    if (!event.isPrimary) return;
    // 新的一次按压，上一次拖拽的 click 余波到此为止。
    suppressClick = false;
    // 等待阶段不捕获指针，鼠标在节点外松开就收不到 pointerup；
    // 新的一次按下说明上一次早已结束，残留的等待状态直接丢弃。
    if (state.type === 'pending') reset();
    if (options.enabled === false || event.button !== 0 || state.type !== 'idle') return;
    const pointerType = resolvePointerType(event.pointerType);
    const pointerTypes = options.pointerTypes ?? ['mouse', 'touch', 'pen'];
    if (!pointerType || !pointerTypes.includes(pointerType)) return;
    if (options.canStart && !options.canStart(event)) return;
    buttonsReported = (event.buttons & 1) !== 0;
    window.addEventListener('pointermove', handleWindowPointerMove, true);
    window.addEventListener('pointerup', handleWindowPointerUp, true);
    if (pointerType === 'touch' && options.touchScroll === 'claim-on-drag') {
      node.addEventListener('touchmove', claimTouchDrag, { passive: false });
    }

    if ((options.slop ?? 0) > 0 || options.canActivate) {
      state = {
        type: 'pending',
        pointerId: event.pointerId,
        pointerType,
        startTarget: event.target,
        origin: dragPoint(event),
      };
      return;
    }
    begin(event, pointerType);
  }

  function activation(pending: Extract<DragState, { type: 'pending' }>, x: number, y: number) {
    const deltaX = x - pending.origin.x;
    const deltaY = y - pending.origin.y;
    if (Math.hypot(deltaX, deltaY) <= (options.slop ?? 0)) return 'pending';
    return isOffAxis(options.axis ?? 'both', deltaX, deltaY) ||
      options.canActivate?.({
        pointerType: pending.pointerType, startTarget: pending.startTarget, deltaX, deltaY,
      }) === false ? 'reject' : 'activate';
  }

  /**
   * 只有确认是这次自定义拖拽才拦原生平移。Pointer Capture 只改变事件投递，
   * 不能阻止 WebView 接管成页面滚动；直接在按下时拦截又会破坏纵向滚动和点按。
   */
  function claimTouchDrag(event: TouchEvent) {
    if (!event.cancelable || event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (state.type === 'dragging' ||
      (state.type === 'pending' && activation(state, touch.clientX, touch.clientY) === 'activate')) {
      event.preventDefault();
    }
  }

  function handlePointerMove(event: PointerEvent) {
    if (state.type === 'idle' || state.pointerId !== event.pointerId) return;
    if (state.type === 'pending') {
      const decision = activation(state, event.clientX, event.clientY);
      if (decision === 'pending') return;
      if (decision === 'reject') {
        reset();
        return;
      }
      suppressClick = true;
      const fromPress = options.origin === 'press';
      begin(event, state.pointerType, fromPress ? state.origin : undefined);
      if (!fromPress) return;
    }
    if (state.type === 'dragging') {
      const detail = tracker.move(dragPoint(event));
      if (detail) options.onMove?.(eventDetail(event, detail, state.pointerType));
    }
  }

  function handlePointerUp(event: PointerEvent) {
    if (state.type === 'idle' || state.pointerId !== event.pointerId) return;
    if (state.type === 'pending') {
      reset();
      return;
    }
    const completedPointerType = state.pointerType;
    const detail = tracker.end(dragPoint(event));
    if (!detail) {
      // 没有起点就算不出结果，按打断处理，保证调用方一定能收到收尾通知。
      reset(true);
      return;
    }
    reset();
    options.onEnd?.(eventDetail(event, detail, completedPointerType));
  }

  /**
   * 鼠标在窗口外松开时（尤其是内嵌 webview），pointerup 可能永远不来，捕获也随之失效，
   * 之后的移动未必落在节点上。所以在 window 上盯着：左键已不在按下状态就按松手收尾，
   * 否则把落在节点外的移动转交给节点的移动处理。
   */
  function handleWindowPointerMove(event: PointerEvent) {
    if (state.type === 'idle' || state.pointerId !== event.pointerId) return;
    if (event.pointerType === 'mouse') {
      if ((event.buttons & 1) !== 0) buttonsReported = true;
      else if (buttonsReported) {
        handlePointerUp(event);
        return;
      }
    }
    // 等待阶段还没捕获指针（捕获失败时拖动中也一样），小把手上指针很快就移出节点，
    // 节点自己收不到这些移动，拖拽就永远起不来；落在节点外的移动在这里接手。
    if (!(event.target instanceof Node && node.contains(event.target))) handlePointerMove(event);
  }

  /** 捕获失效后松手事件落在别处时，由 window 兜底收尾。 */
  function handleWindowPointerUp(event: PointerEvent) {
    if (event.target instanceof Node && node.contains(event.target)) return;
    handlePointerUp(event);
  }

  function handlePointerCancel(event: PointerEvent) {
    if (state.type !== 'idle' && state.pointerId === event.pointerId) reset(true);
  }

  function handleLostPointerCapture(event: PointerEvent) {
    // 捕获被浏览器收回（节点被隐藏等）后，松手事件不一定再回到节点上；
    // 按打断处理，避免调用方永远停在拖动中。自己 reset 时的释放发生在回到 idle 之后，不会走到这里。
    // 触摸按下时子节点可能已经隐式捕获。转交捕获时，子节点的通知会冒泡，不能取消抽屉的拖动。
    if (event.target === node && state.type === 'dragging' && state.pointerId === event.pointerId) {
      reset(true);
    }
  }

  function handleClickCapture(event: MouseEvent) {
    // 键盘触发的 click（detail 为 0）不是这次按压的余波。
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function update(nextOptions: DragOptions) {
    const previousAxis = options.axis ?? 'both';
    const previousTouchScroll = options.touchScroll;
    options = nextOptions;
    const axis = options.axis ?? 'both';
    if (options.enabled === false || options.touchScroll !== previousTouchScroll) reset(true);
    // 只有换轴会让已记录的起点失去意义；回调或开关的更新不该打断进行中的拖拽。
    if (axis !== previousAxis) {
      reset(true);
      tracker = createDragTracker(axis);
    }
  }

  node.addEventListener('pointerdown', handlePointerDown);
  node.addEventListener('pointermove', handlePointerMove);
  node.addEventListener('pointerup', handlePointerUp);
  node.addEventListener('pointercancel', handlePointerCancel);
  node.addEventListener('lostpointercapture', handleLostPointerCapture);
  node.addEventListener('click', handleClickCapture, true);

  return {
    update,
    destroy() {
      node.removeEventListener('pointerdown', handlePointerDown);
      node.removeEventListener('pointermove', handlePointerMove);
      node.removeEventListener('pointerup', handlePointerUp);
      node.removeEventListener('pointercancel', handlePointerCancel);
      node.removeEventListener('lostpointercapture', handleLostPointerCapture);
      node.removeEventListener('click', handleClickCapture, true);
      // 节点在拖动途中被卸载也是一种打断，调用方需要借 onCancel 收拾自己的状态。
      reset(true);
    },
  };
}

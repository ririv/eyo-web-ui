import { TOUCH_CALLOUT_NONE_CLASS } from '../styles/touch';

export type LongPressPointerType = 'mouse' | 'touch' | 'pen';

export type LongPressDetail = Readonly<{
  /** press 表示按住计时达成，contextmenu 表示由右键或键盘菜单键触发。 */
  source: 'press' | 'contextmenu';
  /** 键盘触发时没有指针，为 null。 */
  pointerType: LongPressPointerType | null;
  /** action 所绑定的节点，方便直接用作菜单锚点。 */
  target: HTMLElement;
  x: number;
  y: number;
}>;

export type LongPressOptions = Readonly<{
  enabled?: boolean;
  /** 按住多久算长按。 */
  duration?: number;
  /** 按住期间允许的位移，超过即认为是滚动。 */
  tolerance?: number;
  /** 哪些指针参与长按。鼠标有右键，默认不参与。 */
  pointerTypes?: readonly LongPressPointerType[];
  /**
   * 是否同时接管 contextmenu：
   * - true：右键与菜单键都触发回调
   * - 'keyboard-only'：只接管 Shift+F10 / ContextMenu 键，右键留给宿主自己处理
   * - 'long-press-only'：只抑制按住期间及抬手后补发的菜单，不用 contextmenu 触发回调
   * - false：完全不接管
   */
  contextMenu?: boolean | 'keyboard-only' | 'long-press-only';
  /** 长按达成时是否震动反馈。 */
  haptic?: boolean;
  /** 长按达成时是否清除选区。需要长按选中文本的场景要传 false。 */
  preventSelection?: boolean;
  /** 拒绝不属于此手势的按下，例如正文中的交互控件。 */
  shouldStart?: (event: PointerEvent) => boolean;
  /** 可单独指定显示反馈的元素；不改变接收手势或作为菜单锚点的节点。 */
  feedbackTarget?: HTMLElement;
  onLongPress: (detail: LongPressDetail) => void;
  /** 已触发的长按结束时通知；提前松手未触发时不调用。 */
  onLongPressEnd?: () => void;
}>;

/** 沿用改造前两处手搓实现的时长，手感已经过验证，不要顺手改。 */
const DEFAULT_DURATION = 450;
/**
 * 位移容差。取 10px 是因为它要同时满足两头：
 * 大于手指按住时的自然抖动（几个 px），小于浏览器判定滚动的阈值，
 * 这样才能覆盖住「已经在拖但浏览器还没接管成滚动」的那段窗口。
 */
const DEFAULT_TOLERANCE = 10;
/** 鼠标不参与长按：它有右键，长按对它只会变成误触。 */
const DEFAULT_POINTER_TYPES: readonly LongPressPointerType[] = ['touch', 'pen'];
/**
 * 长按达成后忽略 contextmenu 的窗口。
 * 系统补发的那一次紧跟在长按之后，700ms 足够覆盖；又短到不会吞掉用户
 * 抬手后主动按的下一次右键。
 */
const CONTEXT_MENU_SUPPRESS_WINDOW = 700;

function resolveOptions(options: LongPressOptions) {
  return {
    enabled: options.enabled ?? true,
    duration: options.duration ?? DEFAULT_DURATION,
    tolerance: options.tolerance ?? DEFAULT_TOLERANCE,
    pointerTypes: options.pointerTypes ?? DEFAULT_POINTER_TYPES,
    contextMenu: options.contextMenu ?? true,
    haptic: options.haptic ?? true,
    preventSelection: options.preventSelection ?? true,
    shouldStart: options.shouldStart,
    feedbackTarget: options.feedbackTarget,
    onLongPress: options.onLongPress,
    onLongPressEnd: options.onLongPressEnd,
  };
}

function toPointerType(value: string): LongPressPointerType | null {
  return value === 'mouse' || value === 'touch' || value === 'pen' ? value : null;
}

/** 键盘触发的 contextmenu 没有真实坐标：Chromium 给 detail 0，Firefox 给 button -1。 */
function isKeyboardContextMenu(event: MouseEvent) {
  return event.detail === 0 || event.button === -1;
}

/**
 * 统一的长按手势。
 *
 * 相比手写 setTimeout，它额外处理三件容易漏掉的事：按住滑动要取消、
 * 长按后系统补发的 contextmenu 要去重、键盘菜单键要能走到同一个出口。
 * 这三件事都不是理论风险，改造前的两处手搓实现每一处都踩中了。
 */
export function longPress(node: HTMLElement, options: LongPressOptions) {
  let resolved = resolveOptions(options);
  type ActivePress = { pointerId: number; feedbackTarget: HTMLElement };
  type PressState =
    | { type: 'idle' }
    | (ActivePress & ({
        type: 'waiting';
        timer: ReturnType<typeof setTimeout>;
        x: number;
        y: number;
      } | { type: 'held' }));
  let state: PressState = { type: 'idle' };
  let suppressContextMenuUntil = 0;

  /**
   * iOS 长按链接或图片会弹出系统 callout（链接预览、「存储图片」菜单）。
   *
   * 这和下面 handleContextMenu 处理的是同一类问题 —— 组件已经弹了自己的菜单，
   * 系统菜单不能再叠上来。区别在于 callout 不走 contextmenu 事件，
   * preventDefault 拦不住，只能用 CSS 关掉。
   *
   * 放在 action 里而不是交给四个调用方各写一遍：谁接管了长按，谁就该负责
   * 压掉系统的那一份。停用时要还回去，此时长按语义不属于我们。
   */
  function syncTouchCallout() {
    node.classList.toggle(TOUCH_CALLOUT_NONE_CLASS, resolved.enabled);
  }

  function cancel() {
    if (state.type === 'idle') return;
    const wasHeld = state.type === 'held';
    if (state.type === 'waiting') clearTimeout(state.timer);
    state.feedbackTarget.removeAttribute('data-long-press-feedback');
    state.feedbackTarget.style.removeProperty('--long-press-duration');
    state = { type: 'idle' };
    node.ownerDocument.removeEventListener('pointerup', handlePointerEnd, true);
    node.ownerDocument.removeEventListener('pointercancel', handlePointerEnd, true);
    // 结束通知与反馈清理共用出口，面板无需另起一组指针监听。
    if (wasHeld) resolved.onLongPressEnd?.();
  }

  function fire(detail: LongPressDetail) {
    // 触发菜单只结束计时，不等于松手；保持反馈直到同一指针结束。
    // 原生菜单提前触发时也停止原计时器，避免再次触发。
    if (state.type === 'waiting') {
      clearTimeout(state.timer);
      state = { type: 'held', pointerId: state.pointerId, feedbackTarget: state.feedbackTarget };
    }
    if (resolved.preventSelection) {
      node.ownerDocument.getSelection()?.removeAllRanges();
    }
    if (resolved.haptic) {
      // iOS Safari 没有这个 API，此处静默降级为无触感反馈。
      navigator.vibrate?.(10);
    }
    resolved.onLongPress(detail);
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.isPrimary === false || event.button !== 0) return;
    cancel();
    if (!resolved.enabled) return;
    // 门禁必须逐事件问 pointerType：媒体查询只描述设备的「主」输入机制，
    // 带触摸屏的笔记本恒为 fine，用户抬手戳屏幕时它并不知道。
    const pointerType = toPointerType(event.pointerType);
    if (!pointerType || !resolved.pointerTypes.includes(pointerType)) return;
    if (resolved.shouldStart && !resolved.shouldStart(event)) return;

    // 回调里要报告按下位置而不是触发时的位置，所以在这里就把坐标扣下来。
    const { clientX, clientY } = event;
    const timer = setTimeout(() => {
      suppressContextMenuUntil = Date.now() + CONTEXT_MENU_SUPPRESS_WINDOW;
      fire({ source: 'press', pointerType, target: node, x: clientX, y: clientY });
    }, resolved.duration);
    const feedbackTarget = resolved.feedbackTarget ?? node;
    state = { type: 'waiting', timer, pointerId: event.pointerId, x: clientX, y: clientY, feedbackTarget };
    // CSS 只展示等待过程，时长与手势共用同一个值；不另外计时或按帧更新组件。
    feedbackTarget.style.setProperty('--long-press-duration', `${resolved.duration}ms`);
    feedbackTarget.setAttribute('data-long-press-feedback', '');
    // 松手可能落在新菜单上；仅在手势期间捕获文档事件，避免每条消息常驻监听。
    node.ownerDocument.addEventListener('pointerup', handlePointerEnd, true);
    node.ownerDocument.addEventListener('pointercancel', handlePointerEnd, true);
  }

  /**
   * 按住后拖动即取消。
   *
   * 单靠 pointerleave / pointercancel 是不够的：浏览器一旦接管成原生滚动确实
   * 会补发 pointercancel，但在「手指已经明显在拖、浏览器还没判定为滚动」的那段
   * 窗口里两个事件都不来。典型场景是横向拖动纵向滚动的列表，或者已经滚到边界
   * 还继续往那个方向拖 —— 滚动不发生，于是计时器一路跑到底，菜单莫名弹出。
   */
  function handlePointerMove(event: PointerEvent) {
    if (state.type !== 'waiting' || event.pointerId !== state.pointerId) return;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (Math.hypot(dx, dy) > resolved.tolerance) cancel();
  }

  function handlePointerEnd(event: PointerEvent) {
    if (state.type !== 'idle' && event.pointerId === state.pointerId) cancel();
  }

  function handlePointerLeave(event: PointerEvent) {
    // 菜单出现也可能让原节点收到离开事件，已经触发后不能把它当成松手。
    if (state.type === 'waiting' && event.pointerId === state.pointerId) cancel();
  }

  function handleContextMenu(event: MouseEvent) {
    if (!resolved.enabled || resolved.contextMenu === false) return;

    if (resolved.contextMenu === 'long-press-only') {
      // 右键也可能带 detail: 0，不能靠它判断是否是键盘或手指。
      const fromMouse = 'pointerType' in event && event.pointerType === 'mouse';
      if (!fromMouse && (state.type !== 'idle' || Date.now() < suppressContextMenuUntil)) {
        event.preventDefault();
      }
      return;
    }

    // 触摸和笔在部分平台（尤其 Windows 的笔长按手势）上，系统会在长按达成后
    // 自己补发一次 contextmenu。此时组件已经弹过自己的菜单，这次必须吞掉，
    // 否则浏览器原生菜单会叠在上面，出现两个菜单。
    if (state.type === 'held' || Date.now() < suppressContextMenuUntil) {
      suppressContextMenuUntil = 0;
      event.preventDefault();
      return;
    }

    // 键盘也能开右键菜单（Shift+F10 / ContextMenu 键）。把 contextmenu 监听
    // 放在指针类型门禁后面就会把键盘一起挡掉，这是改造前的实际问题。
    const fromKeyboard = isKeyboardContextMenu(event);
    if (resolved.contextMenu === 'keyboard-only' && !fromKeyboard) return;

    event.preventDefault();
    fire({
      source: 'contextmenu',
      pointerType: fromKeyboard ? null : 'mouse',
      target: node,
      x: event.clientX,
      y: event.clientY,
    });
  }

  // pointermove 必须绑在这里而不是交给调用方：它是取消逻辑的一部分，
  // 漏掉它整个手势就退化成「按住够久就触发」，也就是改造前的行为。
  node.addEventListener('pointerdown', handlePointerDown);
  node.addEventListener('pointermove', handlePointerMove);
  node.addEventListener('pointerup', handlePointerEnd);
  node.addEventListener('pointerleave', handlePointerLeave);
  node.addEventListener('pointercancel', handlePointerEnd);
  node.addEventListener('contextmenu', handleContextMenu);
  syncTouchCallout();

  return {
    update(next: LongPressOptions) {
      resolved = resolveOptions(next);
      if (!resolved.enabled) cancel();
      syncTouchCallout();
    },
    destroy() {
      cancel();
      node.classList.remove(TOUCH_CALLOUT_NONE_CLASS);
      node.removeEventListener('pointerdown', handlePointerDown);
      node.removeEventListener('pointermove', handlePointerMove);
      node.removeEventListener('pointerup', handlePointerEnd);
      node.removeEventListener('pointerleave', handlePointerLeave);
      node.removeEventListener('pointercancel', handlePointerEnd);
      node.removeEventListener('contextmenu', handleContextMenu);
    },
  };
}

/**
 * 长按后紧跟的 click 需要抑制，否则会在弹出菜单之后又触发行本身的点击。
 * 这里把这段样板收成一个小状态机，供调用方在 click capture 阶段使用。
 */
export function createLongPressClickGuard() {
  let armed = false;
  return {
    arm() {
      armed = true;
    },
    /** 返回 true 表示这次 click 是长按余波，调用方应当拦掉。 */
    shouldSuppress() {
      if (!armed) return false;
      armed = false;
      return true;
    },
  };
}

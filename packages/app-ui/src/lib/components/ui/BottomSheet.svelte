<script lang="ts" module>
  export type BottomSheetScrollMemory = { top: number };
</script>

<script lang="ts">
  import { onDestroy, tick, type Snippet } from 'svelte';
  import { fade, type TransitionConfig } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { createDragTracker, drag, portal, modalFocus, type DragReleaseDetail } from '@ririv/shared-kit';
  import { X } from '@lucide/svelte';
  import { IconButton, useDismissLayer } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { resolveSheetDragExit } from './bottomSheetMotion';

  let {
    isOpen,
    label,
    onClose,
    onAfterClose,
    actions,
    fixedContent,
    contentLayout = 'scroll',
    initialFocus = 'auto',
    panelClass = '',
    scrollMemory,
    scrollBasis,
    scrollViewport = $bindable<HTMLDivElement>(),
    children,
  }: {
    isOpen: boolean;
    /** 抽屉标题，同时供读屏软件识别这张浮层的用途。 */
    label: string;
    onClose: () => void;
    /** 抽屉滑出屏幕后通知调用方，可用于同步触发器的退场。 */
    onAfterClose?: () => void;
    /** 标题右侧、关闭按钮之前的附加内容，例如设置入口或当前环境名。 */
    actions?: Snippet;
    /** 标题下方的固定控件，不参与内容区滚动或下拉手势。 */
    fixedContent?: Snippet;
    /** 容器有固定工具栏时，内部列表可单独持有滚动。 */
    contentLayout?: 'scroll' | 'contained';
    initialFocus?: 'auto' | 'close';
    panelClass?: string;
    /** 由调用方持有；仅显式传入时在重新打开后恢复内容滚动位置。 */
    scrollMemory?: BottomSheetScrollMemory;
    /** 保留内容滚动区的起始高度，抽屉限高时仍允许收缩。 */
    scrollBasis?: number;
    scrollViewport?: HTMLDivElement;
    children: Snippet;
  } = $props();

  /** 下滑多远松手就关闭。 */
  const CLOSE_DISTANCE = 72;
  /** 快速下甩也算关闭，px/ms。 */
  const CLOSE_VELOCITY = 0.5;
  /** 超过这个位移才算拖拽，标题栏里的按钮点击不受影响。 */
  const DRAG_SLOP = 8;

  useDismissLayer(
    () => isOpen,
    () => onClose(),
  );

  type Gesture = { type: 'idle' } | { type: 'dragging' | 'closing' | 'closed'; offset: number };
  let gesture = $state<Gesture>({ type: 'idle' });
  let panel = $state<HTMLDivElement>();
  let backdrop = $state<HTMLButtonElement>();
  let releaseAnimations: Animation[] = [];
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cancelAnimations = () => {
    for (const animation of releaseAnimations) animation.cancel();
    releaseAnimations = [];
  };
  onDestroy(cancelAnimations);

  $effect(() => {
    if (isOpen) {
      cancelAnimations();
      gesture = { type: 'idle' };
    }
  });

  function startDrag() {
    if (isOpen && gesture.type === 'idle') gesture = { type: 'dragging', offset: 0 };
  }

  function updateDrag(deltaY: number) {
    if (gesture.type === 'dragging') gesture.offset = Math.max(0, deltaY);
  }

  function cancelDrag() {
    if (gesture.type === 'dragging') gesture = { type: 'idle' };
  }

  async function handleDragEnd({ deltaY, duration, velocityY }: DragReleaseDetail) {
    if (gesture.type !== 'dragging') return;
    const averageSpeed = duration > 0 ? deltaY / duration : 0;
    if (deltaY <= CLOSE_DISTANCE && averageSpeed <= CLOSE_VELOCITY) {
      cancelDrag();
      return;
    }
    const { offset } = gesture;
    const layer = panel;
    const shade = backdrop;
    gesture = { type: 'closing', offset };
    onClose();
    await tick();
    if (gesture.type !== 'closing') return;
    // 调用方可能拒绝关闭（例如安装插件期间）。没有关闭就回到原位。
    if (isOpen) {
      gesture = { type: 'idle' };
      return;
    }

    if (layer && shade && !reducedMotion()) {
      const { end, duration: exitMs, easing } = resolveSheetDragExit(layer.offsetHeight, offset, velocityY);
      // 内层接着手指最后一次写入的位移运动，外层不再叠加普通退场。
      const motion = layer.animate([{ translate: `0 ${offset}px` }, { translate: `0 ${end}px` }], {
        duration: exitMs, easing, fill: 'forwards',
      });
      const dim = shade.animate([{ opacity: getComputedStyle(shade).opacity }, { opacity: 0 }], {
        duration: exitMs, fill: 'forwards',
      });
      releaseAnimations = [motion, dim];
      try {
        await Promise.all([motion.finished, dim.finished]);
      } catch {
        return; // 重新打开或卸载时已取消。
      }
    }
    gesture = { type: 'closed', offset };
    await tick();
    if (!isOpen && gesture.type === 'closed') cancelAnimations();
  }

  /**
   * 内容区已经滚到顶时，继续下拉就转成拖动整个抽屉。
   * touchmove 需要非被动监听才能拦下浏览器自己的滚动与回弹。
   */
  function pullToClose(node: HTMLElement) {
    const tracker = createDragTracker('y');
    let scrollArea = node;
    let touchState:
      | { type: 'idle' }
      | { type: 'pending'; x: number; y: number }
      | { type: 'pulling' } = { type: 'idle' };

    function handleStart(event: TouchEvent) {
      const touch = event.touches[0];
      const nested = event.target instanceof Element
        ? event.target.closest<HTMLElement>('[data-sheet-content-scroll]')
        : null;
      scrollArea = nested && node.contains(nested) ? nested : node;
      if (touchState.type === 'pulling') handleCancel();
      touchState =
        isOpen && gesture.type === 'idle' && event.touches.length === 1 && scrollArea.scrollTop <= 0
          ? { type: 'pending', x: touch.clientX, y: touch.clientY }
          : { type: 'idle' };
    }

    function handleMove(event: TouchEvent) {
      const touch = event.touches[0];
      if (touchState.type === 'idle') return;
      if (event.touches.length !== 1 || !event.cancelable) return handleCancel();
      const point = { x: touch.clientX, y: touch.clientY, time: event.timeStamp };
      if (touchState.type === 'pending') {
        const deltaX = touch.clientX - touchState.x;
        const deltaY = touch.clientY - touchState.y;
        if (Math.hypot(deltaX, deltaY) <= DRAG_SLOP) return;
        // 横向滑动或往上滚都交还给内容区自己处理。
        if (deltaY <= 0 || Math.abs(deltaX) > deltaY || scrollArea.scrollTop > 0) {
          touchState = { type: 'idle' };
          return;
        }
        touchState = { type: 'pulling' };
        tracker.start(point);
        startDrag();
      }
      event.preventDefault();
      const result = tracker.move(point);
      if (result) updateDrag(result.deltaY);
    }

    function handleEnd(event: TouchEvent) {
      if (touchState.type === 'pulling' && event.touches.length === 0 && event.changedTouches.length === 1) {
        const point = event.changedTouches[0]!;
        const result = tracker.end({ x: point.clientX, y: point.clientY, time: event.timeStamp });
        if (result) void handleDragEnd(result);
      }
      touchState = { type: 'idle' };
    }

    function handleCancel() {
      if (touchState.type === 'pulling') cancelDrag();
      tracker.cancel();
      touchState = { type: 'idle' };
    }

    node.addEventListener('touchstart', handleStart, { passive: true });
    node.addEventListener('touchmove', handleMove, { passive: false });
    node.addEventListener('touchend', handleEnd);
    node.addEventListener('touchcancel', handleCancel);
    return {
      destroy() {
        node.removeEventListener('touchstart', handleStart);
        node.removeEventListener('touchmove', handleMove);
        node.removeEventListener('touchend', handleEnd);
        node.removeEventListener('touchcancel', handleCancel);
      },
    };
  }

  /**
   * 从底边整体滑入滑出，只做位移不做淡入。
   * 面板靠 backdrop-blur 做毛玻璃，祖先透明度小于 1 时浏览器会把它当作模糊的取样边界，
   * 背后的页面取不到，动画中途面板就会变成没有模糊的半透明。
   */
  function slideFromBottom(_node: Element) {
    return (): TransitionConfig =>
      !isOpen && gesture.type === 'closed' ? { duration: 0 } : {
        duration: 220,
        easing: cubicOut,
        css: (t) => `transform: translateY(${(1 - t) * 100}%)`,
      };
  }

  function fadeBackdrop(node: Element) {
    return (): TransitionConfig =>
      !isOpen && gesture.type === 'closed' ? { duration: 0 } : fade(node, { duration: 140 });
  }

  let sheetElement: HTMLDivElement | undefined = $state();
  $effect.pre(() => {
    if (!isOpen && scrollMemory && scrollViewport) scrollMemory.top = scrollViewport.scrollTop;
  });

  function mountSheet(node: HTMLElement) {
    const mounted = portal(node);
    if (!scrollMemory || scrollMemory.top === 0) return mounted;
    const content = node.querySelector<HTMLElement>('[data-bottom-sheet-scroll]');
    // 先挂接到文档再恢复，抽屉开始入场时就处在记住的位置，不需要二次定位。
    if (content) content.scrollTop = scrollMemory.top;
    return mounted;
  }

  $effect(() => {
    if (!isOpen || !sheetElement) return;
    // 关闭时立即释放交互隔离；视觉出场动画不应继续占用输入焦点。
    return modalFocus(sheetElement, () => onClose()).destroy;
  });
</script>

{#if isOpen || gesture.type === 'closing'}
  <div
    use:mountSheet
    bind:this={sheetElement}
    class="pointer-events-none fixed inset-0 z-[90]"
    role="dialog"
    aria-label={label}
    aria-modal="true"
    tabindex="-1"
  >
    <button
      bind:this={backdrop}
      type="button"
      tabindex="-1"
      inert={gesture.type === 'closing'}
      class="pointer-events-auto absolute inset-0 bg-scrim"
      aria-label={m.common_cancel()}
      onclick={onClose}
      transition:fadeBackdrop
    ></button>
    <!--
      进出场动画和拖拽位移分两层：都写在同一个元素上会争抢 transition 属性，
      结果是拖拽期间关不掉过渡，跟手变成慢半拍的补间。
    -->
    <div class="pointer-events-auto absolute right-0 bottom-0 left-0" inert={gesture.type === 'closing'} transition:slideFromBottom onoutroend={onAfterClose}>
      <div
        bind:this={panel}
        class="flex max-h-[80vh] flex-col rounded-t-[1.25rem] border border-b-0 border-border-subtle bg-surface-glass px-3 pt-2 pb-[calc(var(--app-safe-area-bottom)+0.75rem)] shadow-app-sheet backdrop-blur-xl {panelClass}"
        role="group"
        style:translate={`0 ${gesture.type === 'idle' ? 0 : gesture.offset}px`}
        style:transition={gesture.type === 'idle' ? 'translate var(--motion-normal) cubic-bezier(0.33, 1, 0.68, 1)' : 'none'}
      >
        <!-- 标题栏本身就是拖拽区，组件显式禁选，不依赖宿主文档的默认规则。 -->
        <div
          class="flex shrink-0 touch-none items-center gap-2 pb-1 pl-3 select-none"
          use:drag={{
            axis: 'y',
            slop: DRAG_SLOP,
            onStart: startDrag,
            // 只跟随向下的位移；往上拽不应该把面板拉离底边。
            onMove: (detail) => updateDrag(detail.deltaY),
            onEnd: (detail) => { void handleDragEnd(detail); },
            onCancel: cancelDrag,
          }}
        >
          <h2
            class="min-w-0 flex-1 truncate text-[15px] font-semibold text-text-primary select-none"
          >
            {label}
          </h2>
          {#if actions}{@render actions()}{/if}
          <IconButton
            class="select-none"
            size="md"
            initialFocus={initialFocus === 'close'}
            ariaLabel={m.common_close()}
            title={m.common_close()}
            onclick={onClose}
          >
            <X size={16} />
          </IconButton>
        </div>
        {#if fixedContent}
          <div class="shrink-0">{@render fixedContent()}</div>
        {/if}
        <!-- 内容可能是一长串目录，面板整体限高后由这里滚动。 -->
        <div
          bind:this={scrollViewport}
          data-bottom-sheet-scroll
          class="min-h-0 flex-1 {contentLayout === 'contained' ? 'flex flex-col overflow-hidden' : 'overflow-y-auto overscroll-contain'}"
          style:flex-basis={scrollBasis === undefined ? undefined : `${scrollBasis}px`}
          use:pullToClose
        >
          {@render children()}
        </div>
      </div>
    </div>
  </div>
{/if}

<script lang="ts">
  import { useDismissLayer } from '../../lib/dismissLayer.svelte';
  import { useActionMenuViewport } from '../../lib/actionMenuViewport';
  import { onDestroy, tick, type Snippet } from 'svelte';
  import { fly } from 'svelte/transition';
  import { clickOutside, portal, POPOVER_GLASS_SURFACE_CLASS } from '@ririv/shared-kit';

  let {
    isOpen,
    children,
    side = 'top',
    align = 'center',
    overflow = 'hidden',
    exclude = [],
    portalAnchor,
    fitScrollArea = false,
    onClose,
    radius = 'popover',
    onpointerenter,
    onpointerleave,
    class: className = '',
  }: {
    isOpen: boolean;
    children: Snippet;
    side?: 'top' | 'right' | 'bottom' | 'left';
    /**
     * 浮层与触发器在 side 垂直方向上的对齐，默认居中。
     * start／end 分别对齐左（上）边缘和右（下）边缘。
     */
    align?: 'start' | 'center' | 'end';
    overflow?: 'hidden' | 'visible';
    exclude?: Array<HTMLElement | undefined>;
    portalAnchor?: HTMLElement;
    /** 让本地锚定浮层的滚动区适配锚点一侧的可见空间。 */
    fitScrollArea?: boolean;
    onClose?: () => void;
    radius?: 'menu' | 'popover';
    onpointerenter?: (event: PointerEvent) => void;
    onpointerleave?: (event: PointerEvent) => void;
    class?: string;
  } = $props();

  // 没有 onClose 的浮层关不掉，不占层。
  useDismissLayer(
    () => isOpen && Boolean(onClose),
    () => onClose?.(),
  );

  let radiusClass = $derived(radius === 'menu' ? 'rounded-menu' : 'rounded-popover');
  const viewport = useActionMenuViewport();
  const viewportPadding = 10;
  const anchorGap = 8;
  let fittedScrollArea = $state<{ side: 'top' | 'bottom'; height: number }>();
  const placementSide = $derived(fitScrollArea && !portalAnchor ? fittedScrollArea?.side ?? side : side);

  const sideClasses = {
    top: 'bottom-full mb-[var(--popover-anchor-gap)]',
    right: 'left-full',
    bottom: 'top-full mt-[var(--popover-anchor-gap)]',
    left: 'right-full',
  };

  const horizontalAlignClasses = {
    start: 'left-0',
    center: 'left-1/2 -translate-x-1/2',
    end: 'right-0',
  };

  const verticalAlignClasses = {
    start: 'top-0',
    center: 'top-1/2 -translate-y-1/2',
    end: 'bottom-0',
  };

  const overflowClasses = {
    hidden: 'overflow-hidden',
    visible: 'overflow-visible',
  };

  function flyOffset() {
    if (side === 'right') {
      return { x: -8, y: 0 };
    }
    if (side === 'left') {
      return { x: 8, y: 0 };
    }
    // 受限列表的边缘可能正好贴近视口余量，入场只淡入，避免动画越界。
    return { x: 0, y: fitScrollArea ? 0 : side === 'top' ? 10 : -10 };
  }

  let alignClass = $derived(
    side === 'top' || side === 'bottom'
      ? horizontalAlignClasses[align]
      : verticalAlignClasses[align],
  );

  let popoverElement = $state<HTMLDivElement>();
  let portalStyle = $state('');
  let cleanupPositionWatch: (() => void) | undefined;

  function attachToBody(node: HTMLElement, anchored: boolean) {
    if (!anchored) return;
    // 锚点变更只更新位置，不能把锚点交给 portal.update 当成挂载目标。
    const { destroy } = portal(node);
    return { destroy };
  }

  function updatePortalPosition() {
    if (!portalAnchor || !popoverElement) return;

    const anchorRect = portalAnchor.getBoundingClientRect();
    const popoverRect = popoverElement.getBoundingClientRect();
    const offset = anchorGap;
    let left = anchorRect.left;
    let top = anchorRect.bottom + offset;

    if (side === 'top' || side === 'bottom') {
      if (align === 'center') {
        left = anchorRect.left + anchorRect.width / 2 - popoverRect.width / 2;
      } else if (align === 'end') {
        left = anchorRect.right - popoverRect.width;
      }
      top =
        side === 'top' ? anchorRect.top - popoverRect.height - offset : anchorRect.bottom + offset;
    } else {
      if (align === 'center') {
        top = anchorRect.top + anchorRect.height / 2 - popoverRect.height / 2;
      } else if (align === 'end') {
        top = anchorRect.bottom - popoverRect.height;
      } else {
        top = anchorRect.top;
      }
      left =
        side === 'left' ? anchorRect.left - popoverRect.width - offset : anchorRect.right + offset;
    }

    left = Math.max(
      viewportPadding,
      Math.min(left, window.innerWidth - popoverRect.width - viewportPadding),
    );
    top = Math.max(
      viewportPadding,
      Math.min(top, window.innerHeight - popoverRect.height - viewportPadding),
    );
    portalStyle = `left: ${left}px; top: ${top}px;`;
  }

  function watchPortalPosition() {
    cleanupPositionWatch?.();
    if (!isOpen || !portalAnchor) return;
    window.addEventListener('resize', updatePortalPosition);
    window.addEventListener('scroll', updatePortalPosition, true);
    cleanupPositionWatch = () => {
      window.removeEventListener('resize', updatePortalPosition);
      window.removeEventListener('scroll', updatePortalPosition, true);
    };
  }

  $effect(() => {
    if (!isOpen || !portalAnchor) {
      cleanupPositionWatch?.();
      cleanupPositionWatch = undefined;
      portalStyle = '';
      return;
    }
    void tick().then(() => {
      updatePortalPosition();
      watchPortalPosition();
    });
  });

  onDestroy(() => cleanupPositionWatch?.());

  $effect(() => {
    const surface = popoverElement;
    const preferred = side;
    if (!isOpen || !fitScrollArea || portalAnchor || !surface ||
      (preferred !== 'top' && preferred !== 'bottom')) return;
    const anchor = surface.offsetParent;
    if (!(anchor instanceof HTMLElement)) return;

    const measure = () => {
      const rect = anchor.getBoundingClientRect();
      const { top, height } = viewport.read();
      const border = surface.offsetHeight - surface.clientHeight;
      const inset = viewportPadding + anchorGap + border;
      const above = Math.max(0, rect.top - top - inset);
      const below = Math.max(0, top + height - rect.bottom - inset);
      const limit = preferred === 'top' ? above : below;
      const other = preferred === 'top' ? below : above;
      // 默认保持展开方向；连一行都放不下时才改用另一侧。
      fittedScrollArea = limit < 48 && other > limit
        ? { side: preferred === 'top' ? 'bottom' : 'top', height: other }
        : { side: preferred, height: limit };
    };

    let disposed = false;
    let pending = false;
    function scheduleMeasure() {
      if (pending) return;
      pending = true;
      void tick().then(() => {
        pending = false;
        if (!disposed) measure();
      });
    }

    measure();
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(anchor);
    window.addEventListener('resize', scheduleMeasure);
    window.addEventListener('scroll', scheduleMeasure, true);
    const unsubscribe = viewport.subscribe(scheduleMeasure);
    return () => {
      disposed = true;
      observer.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
      unsubscribe();
    };
  });

  /**
   * 已弹出的浮层不跟随触发器尺寸变化移动（例如调档时按钮文字变长）。
   * 打开时记下锚点参考位置，之后触发器变化产生的偏移用外边距抵消。
   * 用外边距而不是 transform：居中对齐和飞入动画都占用了 transform，叠加会互相覆盖。
   * 不会出现先偏移再拉回的闪动：ResizeObserver 回调在布局之后、绘制之前执行，
   * Svelte 在同一帧的微任务里写回样式，浏览器重新布局后才绘制，偏移的中间状态不会上屏。
   */
  let anchorShift = $state(0);

  /** 浮层对齐所依据的锚点坐标：居中取中点，start／end 取对应边缘。 */
  function anchorReference(anchor: HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    const horizontal = side === 'top' || side === 'bottom';
    const [startEdge, size] = horizontal ? [rect.left, rect.width] : [rect.top, rect.height];
    if (align === 'center') return startEdge + size / 2;
    return align === 'end' ? startEdge + size : startEdge;
  }

  $effect(() => {
    anchorShift = 0;
    // 非 portal 浮层相对最近的定位祖先排布，即触发器所在的 relative 容器。
    const anchor = popoverElement?.offsetParent;
    if (!isOpen || portalAnchor || !(anchor instanceof HTMLElement)) return;
    // 每次打开重新取基准，所以关闭后再打开会按触发器当前尺寸重新对齐。
    const initial = anchorReference(anchor);
    const observer = new ResizeObserver(() => {
      anchorShift = initial - anchorReference(anchor);
    });
    observer.observe(anchor);
    return () => observer.disconnect();
  });

  let anchorShiftStyle = $derived.by(() => {
    if (anchorShift === 0) return undefined;
    const horizontal = side === 'top' || side === 'bottom';
    // end 对齐按右（下）边缘定位，补偿方向相反。
    if (align === 'end')
      return `${horizontal ? 'margin-right' : 'margin-bottom'}: ${-anchorShift}px;`;
    return `${horizontal ? 'margin-left' : 'margin-top'}: ${anchorShift}px;`;
  });
</script>

{#if isOpen}
  <div
    bind:this={popoverElement}
    role="presentation"
    transition:fly={{ ...flyOffset(), duration: 200 }}
    class="{portalAnchor
      ? 'fixed z-[1000]'
      : `absolute z-[100] ${sideClasses[placementSide]} ${alignClass}`} {radiusClass} {POPOVER_GLASS_SURFACE_CLASS} {overflowClasses[
      overflow
    ]} {className}"
    style={portalAnchor ? portalStyle : anchorShiftStyle}
    style:--popover-anchor-gap={`${anchorGap}px`}
    style:--popover-available-height={fitScrollArea && !portalAnchor && fittedScrollArea
      ? `${fittedScrollArea.height}px` : undefined}
    onmousedown={(e) => e.stopPropagation()}
    onclick={(e) => e.stopPropagation()}
    {onpointerenter}
    {onpointerleave}
    use:clickOutside={{
      callback: () => onClose?.(),
      enabled: Boolean(onClose),
      exclude,
      capture: false,
    }}
    use:attachToBody={portalAnchor !== undefined}
  >
    {@render children()}
  </div>
{/if}

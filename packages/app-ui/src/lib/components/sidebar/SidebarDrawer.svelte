<script lang="ts">
  import type { Snippet } from 'svelte';
  import {
    FROSTED_GLASS_EFFECT_CLASS,
    drag,
    type DragEventDetail,
    type DragOptions,
    type DragReleaseEventDetail,
  } from '@ririv/shared-kit';
  import * as m from '$lib/paraglide/messages.js';
  import { FLOATING_PANEL_MATERIAL } from '$lib/styles/floatingPanelMaterial';
  import {
    canStartSidebarEdgeDrag,
    canActivateSidebarDrawerDrag,
    clampSidebarDrawerOffset,
    resolveSidebarDrawerRelease,
    SIDEBAR_DRAG_SLOP,
    type SidebarDrawerRelease,
  } from './sidebarDrawerGesture';

  /**
   * 移动端抽屉的拖拽状态。
   * - dragging：抽屉跟手，位移写在行内样式上并关掉过渡；offset 是相对展开位置的位移。
   * - settling：刚松手，行内位移撤回、交还给开合 class，由较短的减速过渡补完剩下的距离。
   */
  type DrawerDragState =
    | { type: 'idle' }
    | {
        type: 'dragging';
        from: SidebarDrawerRelease;
        width: number;
        origin: number;
        offset: number;
      }
    | { type: 'settling' };

  let {
    showSidebar,
    splitLayout,
    desktopSidebarOpen,
    closeSidebar,
    openSidebar,
    edgeGestureTarget,
    asideElement = $bindable(),
    referencingConversation = false,
    children,
  }: {
    showSidebar: boolean;
    splitLayout: boolean;
    desktopSidebarOpen: boolean;
    closeSidebar: () => void;
    openSidebar: () => void;
    edgeGestureTarget?: HTMLElement;
    asideElement?: HTMLElement;
    referencingConversation?: boolean;
    children: Snippet;
  } = $props();

  /** 抽屉动画时长，与下面的 duration-300 对应。 */
  const DRAWER_TRANSITION_MS = 300;

  /**
   * 抽屉在屏幕上是否还占着像素——关闭动画播完之前依然算占着。
   *
   * 毛玻璃要靠它来收尾：抽屉滑出屏幕后如果还挂着 backdrop-filter，浏览器仍要为这一层
   * 持续采样并模糊背景，拖累的是整个应用的合成，而不只是侧栏自己的动画。
   * 但又不能在关闭的瞬间就摘掉，否则动画还没播完毛玻璃就先消失了。
   *
   * 起始值取抽屉关闭态，打开态由下面的 effect 在挂载时立即补上。
   */
  let isDrawerOnScreen = $state(false);
  $effect(() => {
    if (showSidebar || drawerDrag.type === 'dragging') {
      isDrawerOnScreen = true;
      return;
    }
    const timer = setTimeout(() => {
      isDrawerOnScreen = false;
    }, DRAWER_TRANSITION_MS);
    return () => clearTimeout(timer);
  });

  /** 桌面端侧栏常驻，不存在滑出屏幕的情况，只看展开状态。 */
  const isGlassActive = $derived(desktopSidebarOpen && (splitLayout || isDrawerOnScreen));

  // 分栏与正文并排，不需要像覆盖正文的抽屉一样加厚底色。
  const glassMaterial = $derived(splitLayout
    ? { background: 'var(--color-frosted-glass-background)', backdropFilter: 'var(--glass-backdrop-filter)' }
    : FLOATING_PANEL_MATERIAL);

  /** 松手后补完剩余距离的时长，与 --motion-slow 对应；比点按开合短，接着手指的惯性走。 */
  const DRAWER_RELEASE_MS = 240;
  /** 与 BottomSheet 松手回弹同一条减速曲线。 */
  const DRAWER_RELEASE_EASING = 'cubic-bezier(0.33, 1, 0.68, 1)';
  let drawerDrag = $state<DrawerDragState>({ type: 'idle' });

  $effect(() => {
    if (drawerDrag.type !== 'settling') return;
    const timer = setTimeout(() => {
      drawerDrag = { type: 'idle' };
    }, DRAWER_RELEASE_MS);
    return () => clearTimeout(timer);
  });

  function handleDrawerDragStart(from: SidebarDrawerRelease) {
    const width = asideElement?.offsetWidth ?? 0;
    if (!asideElement || width <= 0) return;
    // 抽屉可能还在开合动画途中，从它此刻的真实位置接手，起步不会跳一下。
    const origin = clampSidebarDrawerOffset(asideElement.getBoundingClientRect().left, width);
    drawerDrag = { type: 'dragging', from, width, origin, offset: origin };
  }

  function handleDrawerDragMove(detail: DragEventDetail) {
    if (drawerDrag.type !== 'dragging') return;
    drawerDrag.offset = clampSidebarDrawerOffset(
      drawerDrag.origin + detail.deltaX,
      drawerDrag.width,
    );
  }

  function handleDrawerDragEnd(detail: DragReleaseEventDetail) {
    if (drawerDrag.type !== 'dragging') return;
    const { from, origin, width } = drawerDrag;
    const release = resolveSidebarDrawerRelease({
      from,
      offset: clampSidebarDrawerOffset(origin + detail.deltaX, width),
      width,
      velocityX: detail.velocityX,
    });
    // 与收起放在同一次更新里：撤掉行内位移时 class 已经换成收起态，过渡直接从手指松开的位置出发。
    drawerDrag = { type: 'settling' };
    if (release === 'close' && showSidebar) closeSidebar();
    if (release === 'open' && !showSidebar) openSidebar();
  }

  function handleDrawerDragCancel() {
    if (drawerDrag.type === 'dragging') drawerDrag = { type: 'settling' };
  }

  /**
   * 抽屉和遮罩共用一套拖拽：在抽屉任意位置或右侧遮罩上横向拖动都能把抽屉推回去。
   * 鼠标点遮罩即可收起，拖拽只留给触屏和触控笔。
   */
  const drawerDragBase: Omit<DragOptions, 'enabled' | 'onStart'> = {
    axis: 'x',
    slop: SIDEBAR_DRAG_SLOP,
    pointerTypes: ['touch', 'pen'],
    onMove: handleDrawerDragMove,
    onEnd: handleDrawerDragEnd,
    onCancel: handleDrawerDragCancel,
  };
  const drawerDragOptions: DragOptions = $derived({
    ...drawerDragBase,
    enabled: showSidebar && !splitLayout,
    canActivate: canActivateSidebarDrawerDrag,
    onStart: () => handleDrawerDragStart('open'),
  });

  // 起点归聊天表面；不放透明拦截层，点按、滚动和编辑控件仍收到自己的事件。
  $effect(() => {
    const target = edgeGestureTarget;
    if (!target || showSidebar || splitLayout) return;
    const opener = drag(target, {
      ...drawerDragBase,
      canStart: canStartSidebarEdgeDrag,
      onStart: () => handleDrawerDragStart('close'),
    });
    return () => opener.destroy();
  });

  /** 跟手时关掉过渡；松手后换成更短的减速过渡；其余时候交还给 class。 */
  const drawerTransitionDuration = $derived.by(() => {
    if (drawerDrag.type === 'dragging') return '0ms';
    if (drawerDrag.type === 'settling') return `${DRAWER_RELEASE_MS}ms`;
    return undefined;
  });
  const drawerTransitionEasing = $derived(
    drawerDrag.type === 'settling' ? DRAWER_RELEASE_EASING : undefined,
  );
</script>

<!--
  遮罩常驻并与抽屉边缘同步移动，避免动画期间出现未遮挡区域，也避免遮罩垫在毛玻璃抽屉下方。

  位移用 translate 而不是 left：left 是布局属性，动画期间每帧都要重排整个 fixed 层，
  在手机上是实打实的掉帧来源。遮罩改为铺满视口再整体右移，右侧溢出部分不可见，
  fixed 元素也不参与滚动区域计算，不会带出横向滚动。
  淡入淡出同理走 opacity 而不是 background-color，避免每帧重绘。

  开合两态的 pointer-events 与 opacity 必须互斥地写：同一属性的两个工具类同时出现时，
  生效的是样式表里靠后的那个，而不是 class 里写在后面的那个。
  拖拽抽屉时遮罩跟着抽屉边缘走，透明度随露出的比例变化。
-->
<button
  type="button"
  class="fixed inset-0 z-40 touch-none bg-black/35 transition-[translate,opacity] duration-300 ease-in-out {splitLayout
    ? 'hidden'
    : ''} {showSidebar && !referencingConversation ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'}"
  style:translate={drawerDrag.type === 'dragging'
    ? `${drawerDrag.width + drawerDrag.offset}px`
    : showSidebar
      ? 'var(--app-sidebar-open-width, 256px)'
      : '0px'}
  style:opacity={drawerDrag.type === 'dragging'
    ? (drawerDrag.width + drawerDrag.offset) / drawerDrag.width
    : undefined}
  style:transition-duration={drawerTransitionDuration}
  style:transition-timing-function={drawerTransitionEasing}
  tabindex={showSidebar ? 0 : -1}
  aria-hidden={!showSidebar}
  aria-label={m.sidebar_collapse()}
  onclick={closeSidebar}
  onkeydown={(e) => {
    if (e.key === 'Escape') closeSidebar();
  }}
  use:drag={drawerDragOptions}
></button>

<!--
  桌面宽度只由外层 SplitPane 驱动；侧栏填满 pane，避免两层宽度动画产生中间帧错位。
  使用与 SidebarSplitShell 相同的 isSplitLayout 媒体查询切换定位模式，防止浏览器缩放下
  JS 媒体查询与 CSS md: 断点在 768px 临界宽度产生分歧。

  移动端滑动期间提升为独立合成层（will-change），静止且已滑出屏幕时撤掉，
  既不让抽屉动画从零开始建层，也不长期占着显存。

  移动端的 touch-pan-y 把横向位移留给抽屉拖拽、纵向仍交给浏览器滚动；
  滚动容器会重新放开平移，所以下面的会话列表也要单独写一遍。
-->
<aside
  bind:this={asideElement}
  class="flex flex-col overflow-hidden transition-[translate,background-color] duration-300 ease-in-out {splitLayout
    ? 'relative w-full translate-x-0 border-r-0'
    : `fixed inset-y-0 left-0 z-50 w-64 touch-pan-y border-r border-border-subtle ${showSidebar ? 'translate-x-0' : '-translate-x-full'}`}
    pt-[env(safe-area-inset-top)] {FROSTED_GLASS_EFFECT_CLASS}"
  style:background-color={desktopSidebarOpen ? glassMaterial.background : 'transparent'}
  style:--glass-surface-backdrop-filter={isGlassActive ? glassMaterial.backdropFilter : 'none'}
  style:will-change={isDrawerOnScreen && !splitLayout ? 'translate' : 'auto'}
  style:translate={drawerDrag.type === 'dragging' ? `${drawerDrag.offset}px` : undefined}
  style:transition-duration={drawerTransitionDuration}
  style:transition-timing-function={drawerTransitionEasing}
  use:drag={drawerDragOptions}
>
  {@render children()}
</aside>

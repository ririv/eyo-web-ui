<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade } from 'svelte/transition';
  import { useDismissLayer } from '@ririv/shared-kit-svelte';
  import { modalFocus, type ImagePreviewProps } from '@ririv/shared-kit';
  import * as m from './paraglide/messages.js';
  import { imageZoomTransform, thumbnailPose } from './imageViewerZoom.js';
  import ImagePreviewToolbar from './ImagePreviewToolbar.svelte';

  const MAX_SCALE = 3;
  const MIN_SCALE = 0.5;
  const DOUBLE_TAP_MS = 280;
  const GESTURE_SLOP = 10;
  const DISMISS_DISTANCE = 96;
  const OPEN_ANIMATION_MS = 260;
  const CLOSE_ANIMATION_MS = 200;

  type CloseReason = 'regular' | 'swipe';
  type ViewerTransition = 'enter' | 'exit' | 'swipe';
  const initialPose = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 };

  type Gesture =
    | { type: 'idle' }
    | { type: 'ignored' }
    | { type: 'pending'; source: 'image' | 'backdrop'; x: number; y: number; startedAt: number }
    | { type: 'pinch'; distance: number; scale: number }
    | { type: 'pan'; x: number; y: number; offsetX: number; offsetY: number }
    | { type: 'dismiss'; y: number };

  let { src, alt, presentation, description = '' }: ImagePreviewProps = $props();
  const fullscreen = $derived(presentation.type === 'fullscreen' ? presentation : null);
  const open = $derived(presentation.type === 'inline' || presentation.open);
  const thumbnail = $derived(fullscreen?.thumbnail);

  type Zoom = { type: 'relative'; scale: number } | { type: 'actual' };
  let zoom = $state<Zoom>({ type: 'relative', scale: 1 });
  let displayedWidth = $state(0);
  type ImageLoad = { type: 'loading' } | { type: 'ready'; naturalWidth: number } | { type: 'failed' };
  let load = $state<ImageLoad>({ type: 'loading' });
  const actualScale = $derived(load.type === 'ready' && displayedWidth > 0 ? load.naturalWidth / displayedWidth : null);
  const scale = $derived(zoom.type === 'relative' ? zoom.scale : actualScale ?? 1);
  const zoomLimit = $derived(Math.max(MAX_SCALE, actualScale ?? MAX_SCALE));
  let closeReason = $state<CloseReason | null>(null);
  useDismissLayer(
    () => fullscreen?.open === true,
    () => requestClose(),
  );
  let offsetX = $state(0);
  let offsetY = $state(0);
  let dismissOffset = $state(0);
  let rotation = $state(0);
  let gestureTransitionEnabled = $state(true);
  let gesture: Gesture = { type: 'idle' };
  let lastTapAt: number | null = null;
  let mouseDrag = $state<{ id: number; x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  let imageNode = $state<HTMLImageElement>();
  let backdropNode = $state<HTMLButtonElement>();

  const enterMotion = $derived({
    duration: !fullscreen || prefersReducedMotion.current ? 0 : OPEN_ANIMATION_MS,
    easing: cubicOut,
  });
  const exitMotion = $derived({
    duration: !fullscreen || prefersReducedMotion.current ? 0 : CLOSE_ANIMATION_MS,
    easing: cubicOut,
  });

  function imageMotion(
    node: HTMLImageElement,
    motion: typeof enterMotion,
    transition: ViewerTransition,
  ) {
    if (motion.duration === 0) return motion;
    // 下一微任务再测量：图片和 portal 必须已经按最终尺寸排版。
    return () => {
      const style = getComputedStyle(node);
      const source = thumbnail?.isConnected ? thumbnail.getBoundingClientRect() : null;
      const width = Number.parseFloat(style.width);
      const height = Number.parseFloat(style.height);
      // 缩略图因滚动或重排无法作为目标时，不飞向屏外。
      if (
        !source || !source.width || !source.height || !width || !height ||
        source.right <= 0 || source.bottom <= 0 ||
        source.left >= window.innerWidth || source.top >= window.innerHeight
      ) {
        if (transition !== 'swipe') return fade(node, motion);
        const transform = style.transform === 'none' ? '' : style.transform;
        return {
          ...motion,
          css: (t: number, remaining: number) =>
            `transform: translateY(${remaining * 56}px) ${transform}; opacity: ${t};`,
        };
      }

      const transform = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
      const visible = node.getBoundingClientRect();
      const image = {
        left: visible.left + visible.width / 2 - transform.e - width / 2,
        top: visible.top + visible.height / 2 - transform.f - height / 2,
        width,
        height,
      };
      const sourcePose = thumbnailPose(source, image);
      // 离场接续实际姿态；进场终点始终是初始姿态，不读取旧旋转或缩放的过渡帧。
      const viewerPose = transition === 'enter'
        ? initialPose
        : {
            x: transform.e,
            y: transform.f,
            scaleX: Math.hypot(transform.a, transform.b),
            scaleY: Math.hypot(transform.c, transform.d),
            rotation: Math.atan2(transform.b, transform.a) * (180 / Math.PI),
          };
      return { ...motion, css: (t: number) => `transform: ${imageZoomTransform(sourcePose, viewerPose, t)};` };
    };
  }

  function enterImage(node: HTMLImageElement, motion: typeof enterMotion) {
    return imageMotion(node, motion, 'enter');
  }

  function exitImage(node: HTMLImageElement, { swipe, ...motion }: typeof exitMotion & { swipe: boolean }) {
    return imageMotion(node, motion, swipe ? 'swipe' : 'exit');
  }

  function hideThumbnail(_node: HTMLElement, source: HTMLImageElement | undefined) {
    if (!source) return;
    const original = source.style.visibility;
    source.style.visibility = 'hidden';
    return { destroy: () => { source.style.visibility = original; } };
  }

  function requestClose(reason: CloseReason = 'regular') {
    if (!fullscreen?.open || closeReason !== null) return;
    closeReason = reason;
    fullscreen.onClose();
  }

  function mountSurface(element: HTMLDivElement) {
    if (!fullscreen) return;
    // 消息列表位于变换和裁剪容器中；查看器必须挂在 body 下才能覆盖整个视口。
    document.body.append(element);
    const focus = modalFocus(element, () => requestClose());
    return {
      destroy() {
        focus.destroy();
        element.remove();
      },
    };
  }

  // 留住离场所需的姿态；下一次打开须在挂载图片前重置，否则会过渡到上一次的位置。
  $effect.pre(() => {
    if (!open) return;
    void src;
    closeReason = null;
    load = { type: 'loading' };
    resetView();
  });

  function resetView() {
    zoom = { type: 'relative', scale: 1 };
    offsetX = 0;
    offsetY = 0;
    rotation = 0;
    mouseDrag = null;
    resetTouch();
  }

  function setScale(nextScale: number, pivot?: { x: number; y: number }) {
    const next = Math.min(zoomLimit, Math.max(MIN_SCALE, Number(nextScale.toFixed(2))));
    if (next <= 1) {
      offsetX = 0;
      offsetY = 0;
    } else if (pivot && imageNode && next !== scale) {
      const box = imageNode.getBoundingClientRect();
      const delta = 1 - next / scale;
      offsetX += (pivot.x - box.left - box.width / 2) * delta;
      offsetY += (pivot.y - box.top - box.height / 2) * delta;
    }
    zoom = { type: 'relative', scale: next };
  }

  function showActualSize() {
    // 1× 是适配容器后的比例；1:1 用解码后的自然宽度，不受常规放大上限限制。
    if (actualScale === null) return;
    zoom = { type: 'actual' };
    offsetX = 0;
    offsetY = 0;
  }

  function zoomIn() {
    setScale(scale + 0.25);
  }

  function zoomOut() {
    setScale(scale - 0.25);
  }

  // 保留连续角度；重置 360° 到 0° 会让 WebView 把等价朝向插值成反转一整圈。
  function rotateLeft() {
    rotation -= 90;
  }

  function rotateRight() {
    rotation += 90;
  }

  function touchDistance(touches: TouchList) {
    const first = touches[0];
    const second = touches[1];
    return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
  }

  function startDrag(event: PointerEvent) {
    if (event.pointerType === 'touch' || event.button !== 0 || scale <= 1 || closeReason !== null) return;
    event.preventDefault();
    imageNode?.setPointerCapture(event.pointerId);
    mouseDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, offsetX, offsetY };
    gestureTransitionEnabled = false;
  }

  function moveDrag(event: PointerEvent) {
    if (mouseDrag?.id !== event.pointerId) return;
    offsetX = mouseDrag.offsetX + event.clientX - mouseDrag.x;
    offsetY = mouseDrag.offsetY + event.clientY - mouseDrag.y;
  }

  function endDrag(event: PointerEvent) {
    if (mouseDrag?.id !== event.pointerId) return;
    mouseDrag = null;
    gestureTransitionEnabled = true;
  }

  function handleWheel(event: WheelEvent) {
    if (event.target !== imageNode || event.deltaY === 0 || closeReason !== null) return;
    event.preventDefault();
    setScale(scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15), { x: event.clientX, y: event.clientY });
  }

  function imageLoaded(event: Event) {
    if (event.currentTarget instanceof HTMLImageElement) {
      load = { type: 'ready', naturalWidth: event.currentTarget.naturalWidth };
    }
  }

  function handleTouchStart(event: TouchEvent) {
    if (closeReason !== null) return;
    if (event.touches.length > 1) {
      if (gesture.type === 'idle') return;
      event.preventDefault();
      const canPinch =
        gesture.type === 'pinch' ||
        gesture.type === 'pan' ||
        (gesture.type === 'pending' && gesture.source === 'image');
      resetTouch();
      const distance = event.touches.length === 2 && canPinch ? touchDistance(event.touches) : 0;
      if (distance > 0) {
        gesture = { type: 'pinch', distance, scale };
        gestureTransitionEnabled = false;
      } else {
        gesture = { type: 'ignored' };
      }
      return;
    }

    if (gesture.type !== 'idle') return;
    const source = event.target === imageNode ? 'image'
      : event.target === backdropNode ? 'backdrop' : null;
    if (!source || event.touches.length !== 1) return;
    const touch = event.touches[0];
    gesture = { type: 'pending', source, x: touch.clientX, y: touch.clientY, startedAt: event.timeStamp };
  }

  function handleTouchMove(event: TouchEvent) {
    if (gesture.type === 'pinch' && event.touches.length === 2) {
      event.preventDefault();
      setScale(gesture.scale * touchDistance(event.touches) / gesture.distance);
      return;
    }

    if (event.touches.length !== 1 || gesture.type === 'idle') return;
    const touch = event.touches[0];
    if (gesture.type === 'pending') {
      const deltaX = touch.clientX - gesture.x;
      const deltaY = touch.clientY - gesture.y;
      if (Math.hypot(deltaX, deltaY) < GESTURE_SLOP) return;
      // 放大后的图片先处理平移；只有未放大且以向下为主时才接管关闭手势。
      if (scale > 1 && gesture.source === 'image') {
        gesture = { type: 'pan', x: gesture.x, y: gesture.y, offsetX, offsetY };
      } else if (fullscreen && scale <= 1 && deltaY > Math.abs(deltaX)) {
        gesture = { type: 'dismiss', y: gesture.y };
      } else {
        gesture = { type: 'ignored' };
      }
      lastTapAt = null;
      gestureTransitionEnabled = false;
    }
    event.preventDefault();
    if (gesture.type === 'pan') {
      offsetX = gesture.offsetX + touch.clientX - gesture.x;
      offsetY = gesture.offsetY + touch.clientY - gesture.y;
    } else if (gesture.type === 'dismiss') {
      dismissOffset = Math.max(0, touch.clientY - gesture.y);
    }
  }

  function handleTouchEnd(event: TouchEvent) {
    if (gesture.type === 'idle') return;
    if (gesture.type !== 'pending') event.preventDefault();
    if (event.touches.length > 0) {
      // 双指缩放松开一根后，剩下的手指不能接着触发关闭。
      gesture = { type: 'ignored' };
      return;
    }
    const touch = event.changedTouches[0];
    const shouldClose = gesture.type === 'dismiss' && touch !== undefined &&
      touch.clientY - gesture.y >= DISMISS_DISTANCE;
    if (shouldClose) {
      // 保留当前手势位移与遮罩透明度，由离场动画接续，不先回到中心。
      requestClose('swipe');
      return;
    }
    let tap = false;
    if (gesture.type === 'pending' && gesture.source === 'image') {
      tap = Boolean(touch &&
        Math.hypot(touch.clientX - gesture.x, touch.clientY - gesture.y) < GESTURE_SLOP &&
        event.timeStamp - gesture.startedAt <= DOUBLE_TAP_MS);
    }
    const doubleTap = tap && lastTapAt !== null && event.timeStamp - lastTapAt <= DOUBLE_TAP_MS;
    resetTouch();
    if (doubleTap) {
      event.preventDefault();
      setScale(scale > 1 ? 1 : 2);
    } else if (tap) {
      lastTapAt = event.timeStamp;
    }
  }

  function resetTouch() {
    gesture = { type: 'idle' };
    lastTapAt = null;
    dismissOffset = 0;
    gestureTransitionEnabled = true;
  }

  function trackInput(node: HTMLElement) {
    // 默认触摸监听是 passive；接管拖动后须阻止背景按钮生成点击。
    const options = { passive: false };
    const releases: (() => void)[] = [];
    function listen<K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void) {
      node.addEventListener(type, handler, options);
      releases.push(() => node.removeEventListener(type, handler));
    }
    listen('touchstart', handleTouchStart);
    listen('touchmove', handleTouchMove);
    listen('touchend', handleTouchEnd);
    listen('touchcancel', resetTouch);
    listen('wheel', handleWheel);
    return {
      destroy() {
        for (const release of releases) release();
      },
    };
  }
</script>

{#if open}
  <div
    use:mountSurface
    use:hideThumbnail={thumbnail}
    use:trackInput
    class={fullscreen ? 'fixed inset-0 z-50 overflow-hidden text-white' : 'relative h-full w-full overflow-hidden bg-bg-secondary text-text-primary'}
    role={fullscreen ? 'dialog' : 'group'}
    aria-label={alt || m.image_viewer_image_alt()}
    aria-modal={fullscreen ? true : undefined}
    inert={closeReason !== null}
  >
  {#if fullscreen}
    <div
      class="pointer-events-none absolute inset-0 bg-black/85 backdrop-blur-sm {gestureTransitionEnabled
        ? 'motion-safe:transition-opacity motion-safe:duration-150'
        : ''}"
      style:opacity={1 - Math.min(dismissOffset / 240, 0.8)}
      aria-hidden="true"
      in:fade|global={enterMotion}
      out:fade|global={exitMotion}
    ></div>
    <button
      bind:this={backdropNode}
      class="absolute inset-0 cursor-zoom-out touch-none"
      onclick={() => requestClose()}
      tabindex="-1"
      aria-label={m.image_viewer_close()}
    ></button>
  {/if}
    <div class="relative flex h-full w-full flex-col {fullscreen ? 'image-viewer-content pointer-events-none' : ''}">
      <div class={fullscreen
        ? 'image-viewer-toolbar pointer-events-auto absolute z-10'
        : 'z-10 flex shrink-0 justify-center px-2 pt-2'}
        in:fade={enterMotion}
        out:fade={exitMotion}
      >
        <ImagePreviewToolbar
          {zoomIn} {zoomOut} {rotateLeft} {rotateRight} {resetView} {showActualSize}
          atMinimum={scale <= MIN_SCALE} atMaximum={scale >= zoomLimit}
          actualSizeAvailable={actualScale !== null}
          onClose={fullscreen ? () => requestClose() : undefined}
          mode={fullscreen ? 'fullscreen' : 'inline'}
        />
      </div>
      <!-- 全屏转场允许图片越过内容区和安全区，裁剪只在整个视口的边缘发生。 -->
      <div class="pointer-events-none relative flex min-h-0 flex-1 items-center justify-center {fullscreen ? 'p-6' : 'overflow-hidden p-2'}">
        {#if load.type === 'failed'}
          <p role="status" class="absolute inset-0 grid place-items-center text-sm">{m.image_viewer_load_failed()}</p>
        {/if}
        {#key src}
        <!-- 转场由外层 open 驱动，不能只响应这层 key 的变化。 -->
        <img
          bind:this={imageNode}
          bind:offsetWidth={displayedWidth}
          {src}
          alt={alt || description || m.image_viewer_image_alt()}
          class="pointer-events-auto max-w-full touch-none object-contain select-none {fullscreen
            ? 'max-h-[min(82dvh,100%)] rounded-lg shadow-[0_24px_80px_-40px_rgba(0,0,0,0.95)]'
            : 'max-h-full'} {gestureTransitionEnabled
            ? 'motion-safe:transition-transform motion-safe:duration-150'
            : ''}"
          class:invisible={load.type === 'failed'}
          class:cursor-grab={scale > 1 && !mouseDrag}
          class:cursor-grabbing={mouseDrag !== null}
          style={`transform: translate3d(${offsetX}px, ${offsetY + dismissOffset}px, 0) scale(${scale}) rotate(${rotation}deg);`}
          draggable="false"
          onload={imageLoaded}
          onerror={() => { load = { type: 'failed' }; }}
          onpointerdown={startDrag}
          onpointermove={moveDrag}
          onpointerup={endDrag}
          onpointercancel={endDrag}
          onlostpointercapture={endDrag}
          in:enterImage|global={enterMotion}
          out:exitImage|global={{ ...exitMotion, swipe: closeReason === 'swipe' }}
        />
        {/key}
      </div>
      {#if description}
        <div
          class="pointer-events-none mx-auto w-full max-w-3xl px-6 pb-6"
          in:fade|global={enterMotion}
          out:fade|global={exitMotion}
        >
          <div
            class="rounded-2xl bg-black/35 px-4 py-3 text-sm leading-relaxed text-white/80 shadow-[0_10px_30px_-18px_rgba(0,0,0,0.9)] ring-1 ring-white/10 backdrop-blur-xl"
          >
            {description}
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  /* 挂到 body 的模态层背景铺满视口，内容与应用标题栏使用同一套平台插值。 */
  .image-viewer-content {
    padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
      max(env(safe-area-inset-bottom, 0px), var(--app-safe-area-bottom, 0px)) env(safe-area-inset-left, 0px);
  }

  .image-viewer-toolbar {
    top: calc(env(safe-area-inset-top, 0px) + 1rem);
    right: calc(env(safe-area-inset-right, 0px) + 1rem);
  }
</style>

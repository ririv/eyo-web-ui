<script lang="ts">
  import { onDestroy } from 'svelte';
  import { readNestedScroll, scrollNestedBy } from './nestedScroll';

  let {
    container,
    content,
    controls,
    label,
    orientation = 'vertical',
    mode = 'interactive',
    revealOnClick = false,
    nestedSelector,
    onDragStart,
    onDragEnd,
    class: className = '',
  }: {
    container?: HTMLElement | null;
    content?: HTMLElement | null;
    controls: string;
    label: string;
    orientation?: 'vertical' | 'horizontal';
    mode?: 'interactive' | 'indicator';
    /** 点击内容时短暂显示，不改变滑块是否可拖动。 */
    revealOnClick?: boolean;
    /** 纵向滚动条可把容器内匹配的嵌套滚动区计入同一条滑块，不再各自显示。 */
    nestedSelector?: string;
    onDragStart?: () => void;
    onDragEnd?: () => void;
    class?: string;
  } = $props();

  let isScrolling = $state(false);
  let isHovering = $state(false);
  let canScroll = $state(false);
  let thumbOffset = $state(0);
  let thumbSize = $state(0);
  let valueNow = $state(0);
  let drag: {
    pointerId: number;
    coordinate: number;
    offset: number;
    container: HTMLElement;
    unlock: () => void;
  } | null = null;
  let hasUserScrollIntent = $state(false);
  let hideTimeoutId: number | undefined;
  let resizeObserver: ResizeObserver | undefined;
  let observedContainer: HTMLElement | null | undefined;
  let observedContent: HTMLElement | null | undefined;
  let observedTrack: HTMLElement | undefined;
  let trackElement: HTMLElement | undefined = $state();

  function readVertical(target: HTMLElement) {
    return nestedSelector
      ? readNestedScroll(target, nestedSelector)
      : { offset: target.scrollTop, size: target.scrollHeight };
  }

  function setOffset(target: HTMLElement, offset: number) {
    if (orientation === 'horizontal') target.scrollLeft = offset;
    else if (nestedSelector)
      scrollNestedBy(target, nestedSelector, offset - readVertical(target).offset);
    else target.scrollTop = offset;
    updateMetrics();
  }

  function updateMetrics() {
    if (!container) return;
    const vertical = orientation === 'vertical' ? readVertical(container) : undefined;
    const scrollOffset = vertical ? vertical.offset : container.scrollLeft;
    const scrollSize = vertical ? vertical.size : container.scrollWidth;
    const clientSize = orientation === 'vertical' ? container.clientHeight : container.clientWidth;
    const trackSize = trackElement
      ? orientation === 'vertical'
        ? trackElement.clientHeight
        : trackElement.clientWidth
      : clientSize;
    canScroll = scrollSize > clientSize + 1;
    if (!canScroll) {
      thumbOffset = 0;
      thumbSize = 0;
      valueNow = 0;
      return;
    }

    thumbSize = Math.min(trackSize, Math.max(28, (clientSize / scrollSize) * trackSize));
    thumbOffset = (scrollOffset / (scrollSize - clientSize)) * (trackSize - thumbSize);
    valueNow = Math.round((scrollOffset / (scrollSize - clientSize)) * 100);
  }

  function resetHideTimeout() {
    if (hideTimeoutId) clearTimeout(hideTimeoutId);
    hideTimeoutId = window.setTimeout(() => {
      hasUserScrollIntent = false;
      if (!isHovering) isScrolling = false;
    }, 1000);
  }

  function handleScrollIntent() {
    if (mode !== 'indicator') return;
    hasUserScrollIntent = true;
    resetHideTimeout();
  }

  $effect(() => {
    const target = container;
    if (!target || !revealOnClick) return;
    const reveal = () => {
      if (!canScroll) return;
      hasUserScrollIntent = true;
      isScrolling = true;
      resetHideTimeout();
    };
    target.addEventListener('click', reveal, { passive: true });
    return () => target.removeEventListener('click', reveal);
  });

  function handleScroll(event: Event) {
    if (
      event.target !== container &&
      !(nestedSelector && event.target instanceof Element && event.target.matches(nestedSelector))
    )
      return;
    updateMetrics();
    if (mode === 'indicator' && !hasUserScrollIntent) return;
    isScrolling = true;
    resetHideTimeout();
  }

  function handleThumbPointerEnter() {
    if (!canScroll || (mode === 'indicator' && !isScrolling)) return;
    isHovering = true;
    if (mode === 'interactive') isScrolling = true;
    if (hideTimeoutId) clearTimeout(hideTimeoutId);
  }

  function handleThumbPointerLeave() {
    if (drag) return;
    isHovering = false;
    resetHideTimeout();
  }

  function handleThumbPointerDown(event: PointerEvent) {
    if (mode !== 'interactive' || !container || !canScroll || drag || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onDragStart?.();
    const target = container;
    const axis = orientation === 'vertical' ? 'overflow-y' : 'overflow-x';
    const overflow = target.style.getPropertyValue(axis);
    const priority = target.style.getPropertyPriority(axis);
    // 惯性滚动会继续改写滚动位置，而滑块拖动按按下时的固定起点计算。
    // 两者同时写入时，手指没动正文也会滑走，下一次移动又会跳回拖动的位置。
    // 先停止惯性再读取起点，拖动期间只允许 JS 写入，松手或取消时恢复原样式。
    target.style.setProperty(axis, 'hidden', 'important');
    void target.offsetHeight;
    drag = {
      pointerId: event.pointerId,
      coordinate: orientation === 'vertical' ? event.clientY : event.clientX,
      offset: orientation === 'vertical' ? readVertical(target).offset : target.scrollLeft,
      container: target,
      unlock: () => target.style.setProperty(axis, overflow, priority),
    };
    isScrolling = true;
    isHovering = true;
    window.addEventListener('pointermove', handleThumbPointerMove);
    window.addEventListener('pointerup', handleThumbPointerEnd);
    window.addEventListener('pointercancel', handleThumbPointerEnd);
    window.addEventListener('blur', finishDrag);
  }

  function handleThumbPointerMove(event: PointerEvent) {
    if (!container || !canScroll || !drag || drag.container !== container || event.pointerId !== drag.pointerId) return;
    const clientSize = orientation === 'vertical' ? container.clientHeight : container.clientWidth;
    const scrollSize = orientation === 'vertical' ? readVertical(container).size : container.scrollWidth;
    const availableTrackSize = trackElement
      ? (orientation === 'vertical' ? trackElement.clientHeight : trackElement.clientWidth) -
        thumbSize
      : clientSize - thumbSize;
    if (availableTrackSize <= 0) return;
    const coordinate = orientation === 'vertical' ? event.clientY : event.clientX;
    const scrollOffset =
      drag.offset +
      ((coordinate - drag.coordinate) / availableTrackSize) * (scrollSize - clientSize);
    setOffset(container, scrollOffset);
  }

  function handleThumbPointerEnd(event: PointerEvent) {
    if (event.pointerId === drag?.pointerId) finishDrag();
  }

  function finishDrag() {
    if (!drag) return;
    drag.unlock();
    drag = null;
    window.removeEventListener('pointermove', handleThumbPointerMove);
    window.removeEventListener('pointerup', handleThumbPointerEnd);
    window.removeEventListener('pointercancel', handleThumbPointerEnd);
    window.removeEventListener('blur', finishDrag);
    isHovering = false;
    resetHideTimeout();
    onDragEnd?.();
  }

  function handleThumbKeydown(event: KeyboardEvent) {
    if (mode !== 'interactive' || !container || !canScroll) return;

    const lineStep = 48;
    const clientSize = orientation === 'vertical' ? container.clientHeight : container.clientWidth;
    const pageStep = clientSize * 0.85;
    let delta = 0;
    switch (event.key) {
      case 'ArrowUp':
        if (orientation !== 'vertical') return;
        delta = -lineStep;
        break;
      case 'ArrowDown':
        if (orientation !== 'vertical') return;
        delta = lineStep;
        break;
      case 'ArrowLeft':
        if (orientation !== 'horizontal') return;
        delta = -lineStep;
        break;
      case 'ArrowRight':
        if (orientation !== 'horizontal') return;
        delta = lineStep;
        break;
      case 'PageUp':
        delta = -pageStep;
        break;
      case 'PageDown':
        delta = pageStep;
        break;
      case 'Home':
        setOffset(container, 0);
        event.preventDefault();
        return;
      case 'End':
        setOffset(container, orientation === 'vertical' ? readVertical(container).size : container.scrollWidth);
        event.preventDefault();
        return;
      default:
        return;
    }

    const offset = orientation === 'vertical' ? readVertical(container).offset : container.scrollLeft;
    setOffset(container, offset + delta);
    event.preventDefault();
  }

  function disconnectObservedElements() {
    resizeObserver?.disconnect();
    if (observedContainer) {
      observedContainer.removeEventListener('scroll', handleScroll, { capture: true });
      observedContainer.removeEventListener('pointerdown', handleScrollIntent);
      observedContainer.removeEventListener('wheel', handleScrollIntent);
    }
    resizeObserver = undefined;
    observedContainer = undefined;
    observedContent = undefined;
    observedTrack = undefined;
  }

  $effect(() => {
    if (drag && (drag.container !== container || mode !== 'interactive')) finishDrag();
    if (
      observedContainer === container &&
      observedContent === content &&
      observedTrack === trackElement
    ) {
      return;
    }
    disconnectObservedElements();
    if (!container) return;

    observedContainer = container;
    observedContent = content;
    observedTrack = trackElement;
    // 观察器首次通知已包含初始尺寸；不要在页面刚挂载时用 tick 再同步测两次。
    resizeObserver = new ResizeObserver(updateMetrics);
    resizeObserver.observe(container);
    if (content) resizeObserver.observe(content);
    if (trackElement) resizeObserver.observe(trackElement);
    // 捕获阶段同时收到嵌套滚动区的 scroll，滑块随思考等内框一起移动。
    container.addEventListener('scroll', handleScroll, { capture: true });
    container.addEventListener('pointerdown', handleScrollIntent, { passive: true });
    container.addEventListener('wheel', handleScrollIntent, { passive: true });
  });

  $effect(() => {
    if (mode !== 'indicator' || hasUserScrollIntent) return;
    isScrolling = false;
    isHovering = false;
  });

  onDestroy(() => {
    finishDrag();
    if (hideTimeoutId) clearTimeout(hideTimeoutId);
    disconnectObservedElements();
  });
</script>

{#snippet thumbVisual()}
  <span class="overlay-scrollbar-thumb-visual absolute rounded-full" aria-hidden="true"></span>
{/snippet}

<span
  bind:this={trackElement}
  role="presentation"
  class="overlay-scrollbar-track absolute {orientation === 'vertical'
    ? 'inset-y-0 right-0 w-4'
    : 'inset-x-0 bottom-0 h-4'} {className}"
  class:is-vertical={orientation === 'vertical'}
  class:is-horizontal={orientation === 'horizontal'}
  class:is-interactive={mode === 'interactive'}
  class:is-indicator={mode === 'indicator'}
  class:can-scroll={canScroll}
  class:is-visible={canScroll && (isScrolling || (mode === 'interactive' && isHovering))}
  class:is-hovering={isHovering}
>
  {#if mode === 'interactive'}
    <span
      role="scrollbar"
      aria-label={label}
      aria-controls={controls}
      aria-orientation={orientation}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={valueNow}
      tabindex={canScroll ? 0 : -1}
      class="overlay-scrollbar-thumb absolute {orientation === 'vertical'
        ? 'top-0 right-0'
        : 'bottom-0 left-0'}"
      style:height={orientation === 'vertical' ? `${thumbSize}px` : undefined}
      style:width={orientation === 'horizontal' ? `${thumbSize}px` : undefined}
      style:transform={orientation === 'vertical'
        ? `translateY(${thumbOffset}px)`
        : `translateX(${thumbOffset}px)`}
      onpointerenter={handleThumbPointerEnter}
      onpointerleave={handleThumbPointerLeave}
      onpointerdown={handleThumbPointerDown}
      onkeydown={handleThumbKeydown}
    >
      {@render thumbVisual()}
    </span>
  {:else}
    <span
      role="presentation"
      aria-hidden="true"
      class="overlay-scrollbar-thumb absolute {orientation === 'vertical'
        ? 'top-0 right-0'
        : 'bottom-0 left-0'}"
      style:height={orientation === 'vertical' ? `${thumbSize}px` : undefined}
      style:width={orientation === 'horizontal' ? `${thumbSize}px` : undefined}
      style:transform={orientation === 'vertical'
        ? `translateY(${thumbOffset}px)`
        : `translateX(${thumbOffset}px)`}
    >
      {@render thumbVisual()}
    </span>
  {/if}
</span>

<style>
  :global(.overlay-scrollbar-target::-webkit-scrollbar) {
    width: 0;
    height: 0;
  }

  :global(.overlay-scrollbar-target) {
    scrollbar-width: none;
  }

  .overlay-scrollbar-track {
    opacity: 0;
    pointer-events: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    transition: opacity var(--motion-normal) ease;
  }

  .overlay-scrollbar-track.is-visible {
    opacity: 1;
  }

  .overlay-scrollbar-track.is-interactive.can-scroll .overlay-scrollbar-thumb {
    pointer-events: auto;
  }

  .overlay-scrollbar-track.is-indicator {
    pointer-events: none;
  }

  .overlay-scrollbar-thumb {
    pointer-events: none;
    cursor: default;
    touch-action: none;
  }

  .overlay-scrollbar-thumb-visual {
    background: var(--color-scrollbar-thumb);
    transition:
      width var(--motion-fast) ease-out,
      height var(--motion-fast) ease-out,
      background-color var(--motion-fast) ease;
  }

  .overlay-scrollbar-track.is-vertical .overlay-scrollbar-thumb {
    width: 100%;
  }

  .overlay-scrollbar-track.is-horizontal .overlay-scrollbar-thumb {
    height: 100%;
  }

  .overlay-scrollbar-track.is-vertical .overlay-scrollbar-thumb-visual {
    inset-block: 0;
    right: 0;
    width: var(--app-scrollbar-size);
  }

  .overlay-scrollbar-track.is-horizontal .overlay-scrollbar-thumb-visual {
    inset-inline: 0;
    bottom: 0;
    height: var(--app-scrollbar-size);
  }

  .overlay-scrollbar-track.is-horizontal.is-indicator .overlay-scrollbar-thumb-visual {
    height: 2px;
    background: var(--color-scrollbar-thumb-hover);
  }

  /* 浮层滚动条只在滚动时短暂出现，使用较深的颜色保证可见；悬停时再加宽 */
  .overlay-scrollbar-track.is-visible .overlay-scrollbar-thumb-visual,
  .overlay-scrollbar-track.is-hovering .overlay-scrollbar-thumb-visual {
    background: var(--color-scrollbar-thumb-hover);
  }

  .overlay-scrollbar-track.is-interactive.is-hovering.is-vertical .overlay-scrollbar-thumb-visual {
    width: 7px;
  }

  .overlay-scrollbar-track.is-interactive.is-hovering.is-horizontal
    .overlay-scrollbar-thumb-visual {
    height: 7px;
  }
</style>

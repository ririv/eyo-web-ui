<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import * as m from '../paraglide/messages.js';
  import { paintCanvasFrame } from './canvasFrame';
  import { pageAt, pageLayout, pageWindow, pageZoomScroll, type PageSlot } from './pageWindow';
  import type { PreviewSession } from './previewSession';
  import { officeZoom, viewportZoom, type ZoomPoint, type ZoomStep } from './viewportZoom';

  let { session, title, onFirstPaint }: {
    session: Extract<PreviewSession, { type: 'pages' }>;
    title: string;
    onFirstPaint(): void;
  } = $props();

  let viewport = $state<HTMLDivElement>();
  let width = $state(0);
  let height = $state(0);
  let scrollTop = $state(0);
  let zoom = $state(1);
  let zooming = $state(false);
  const layout = $derived(pageLayout(session.sizes, width, zoom));
  const first = $derived(width && height ? pageAt(layout.pages, scrollTop) : -1);
  const last = $derived(width && height ? pageAt(layout.pages, scrollTop + height) : -1);
  const windowed = $derived(pageWindow(layout.pages, first, last));
  const targets = new SvelteMap<number, HTMLCanvasElement>();
  const pageStatus = new SvelteMap<number, 'ready' | 'error'>();
  const completed = new WeakMap<HTMLCanvasElement, PageSlot>();

  type Task = { slot: PageSlot; target: HTMLCanvasElement };
  let pending: Task[] = [];
  let active: { task: Task; controller: AbortController } | undefined;
  let nextFrame: number | undefined;
  let previousLayout: typeof layout | undefined;
  let previousViewportWidth = 0;
  let scrollRequest = 0;

  $effect.pre(() => {
    const current = layout;
    const element = viewport;
    const previous = previousLayout;
    const previousWidth = previousViewportWidth;
    previousLayout = current;
    previousViewportWidth = width;
    // 视口变宽时维持阅读位置；手势自己的中心点由 applyZoom 处理。
    if (!element || !width || !previous || !previousWidth || width === previousWidth) return;
    const origin = { x: 0, y: 0 };
    moveScroll(element, pageZoomScroll(previous, current, { x: element.scrollLeft, y: element.scrollTop }, origin, origin), current);
  });

  function moveScroll(element: HTMLDivElement, point: ZoomPoint, expectedLayout: typeof layout) {
    const request = ++scrollRequest;
    scrollTop = Math.max(0, Math.min(point.y, expectedLayout.height - height));
    void tick().then(() => {
      if (request !== scrollRequest || viewport !== element) return;
      element.scrollTo({ left: point.x, top: scrollTop, behavior: 'instant' });
      scrollTop = element.scrollTop;
    });
  }

  function applyZoom(step: ZoomStep) {
    if (!viewport) return;
    const current = layout;
    const scroll = { x: viewport.scrollLeft, y: viewport.scrollTop };
    zoom = officeZoom(zoom * step.factor);
    moveScroll(viewport, pageZoomScroll(current, layout, scroll, step.from, step.to), layout);
  }

  const zoomOptions = { zoom: () => zoom, apply: applyZoom, active: (value: boolean) => { zooming = value; } };

  $effect(() => {
    const tasks = zooming ? [] : windowed.priority.flatMap((slot) => {
      const target = targets.get(slot.index);
      return target ? [{ slot, target }] : [];
    });
    untrack(() => {
      pending = tasks;
      if (active && !tasks.some(({ slot, target }) => slot === active?.task.slot && target === active.task.target)) {
        active.controller.abort();
      }
      schedule();
    });
  });

  $effect(() => () => {
    pending = [];
    active?.controller.abort();
    if (nextFrame !== undefined) cancelAnimationFrame(nextFrame);
    nextFrame = undefined;
  });

  function registerCanvas(target: HTMLCanvasElement, index: number) {
    targets.set(index, target);
    return {
      destroy() {
        if (active?.task.target === target) active.controller.abort();
        targets.delete(index);
        pageStatus.delete(index);
        target.width = 0;
        target.height = 0;
      },
    };
  }

  function schedule() {
    if (active || nextFrame !== undefined) return;
    const task = pending.find(({ target, slot }) => completed.get(target) !== slot);
    if (!task) return;
    nextFrame = requestAnimationFrame(() => {
      nextFrame = undefined;
      const next = pending.find(({ target, slot }) => completed.get(target) !== slot);
      if (next) void draw(next);
    });
  }

  async function draw(task: Task) {
    const controller = new AbortController();
    const { signal } = controller;
    active = { task, controller };
    const { target, slot } = task;
    try {
      // 多页同时持有 Canvas 时限制单页像素量；绘制按帧串行，避免预绘抢首屏。
      await paintCanvasFrame(target, session.frame(slot.index), () => slot.scale, signal, 4_000_000);
      signal.throwIfAborted();
      pageStatus.set(slot.index, 'ready');
      onFirstPaint();
    } catch (error: unknown) {
      if (!signal.aborted) {
        pageStatus.set(slot.index, 'error');
        console.error('BetterOffice 渲染失败', error);
      }
    } finally {
      if (!signal.aborted) completed.set(target, slot);
      active = undefined;
      schedule();
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex (预览区域可用键盘滚动和缩放) -->
<div class="relative min-h-0 flex-1 overflow-auto [overflow-anchor:none] [touch-action:pan-x_pan-y]"
  role="region" aria-label={title} tabindex="0" aria-keyshortcuts="+ - 0"
  use:viewportZoom={zoomOptions} bind:this={viewport}
  bind:clientWidth={width} bind:clientHeight={height}
  onscroll={(event) => { scrollTop = event.currentTarget.scrollTop; }}
  data-office-page-scroll>
  <div class="relative" style:width={`${layout.width}px`} style:height={`${layout.height}px`}>
    {#each windowed.slots as slot (slot.index)}
      {@const status = pageStatus.get(slot.index)}
      {@const label = m.office_preview_page({ page: slot.index + 1, total: session.sizes.length })}
      <div class="absolute left-1/2 -translate-x-1/2 bg-white" style:top={`${slot.top}px`}
        style:width={`${slot.width}px`} style:height={`${slot.height}px`} data-office-page={slot.index + 1}>
        <canvas class="h-full! w-full! {status === 'ready' ? 'block' : 'hidden'}" use:registerCanvas={slot.index}
          aria-label={session.sizes.length > 1 ? `${title} · ${label}` : title}
          width="0" height="0"></canvas>
        {#if slot.index < session.sizes.length - 1}
          <div class="pointer-events-none absolute inset-x-0 top-full h-px bg-border-primary" aria-hidden="true"></div>
        {/if}
        {#if status === 'error'}
          <p role="alert" class="p-6 text-center text-sm text-neutral-600">{m.office_preview_failed()}</p>
        {/if}
      </div>
    {/each}
  </div>
</div>

<script lang="ts">
  import { tick } from 'svelte';
  import type { WholeFileDownloadProgress } from '@ririv/shared-kit';
  import { DownloadProgress } from '@ririv/shared-kit-svelte';
  import * as m from '../paraglide/messages.js';
  import PagedCanvasPreview from './PagedCanvasPreview.svelte';
  import WorksheetTabs from '../components/office/WorksheetTabs.svelte';
  import { OfficePreviewLimit, readOfficePackage, type OfficeFormat } from '../components/office/officePackage';
  import { openBetterOffice, type PreviewSession } from './previewSession';
  import { paintCanvasFrame } from './canvasFrame';
  import { officeZoom, scaledScrollPoint, viewportZoom, type ZoomPoint, type ZoomStep } from './viewportZoom';

  let { format, url, title }: { format: OfficeFormat; url: string; title: string } = $props();
  type Status =
    | { type: 'loading' }
    | { type: 'downloading'; progress: WholeFileDownloadProgress }
    | { type: 'ready'; session: PreviewSession }
    | { type: 'error'; reason: 'limit' | 'failed' };
  let status = $state.raw<Status>({ type: 'loading' });
  let page = $state(0);
  let drawing = $state<'loading' | 'ready' | 'error'>('loading');
  let canvas = $state<HTMLCanvasElement>();
  let viewport = $state<HTMLDivElement>();
  let viewportWidth = $state(0);
  let viewportHeight = $state(0);
  let scroll = $state.raw({ x: 0, y: 0 });
  let zoom = $state(1);
  let zooming = $state(false);
  let painted = $state.raw<{ zoom: number; position: ZoomPoint }>();
  let scrollRequest = 0;
  const sheetTransform = $derived.by(() => {
    if (!painted || painted.zoom === zoom && !zooming) return undefined;
    const factor = zoom / painted.zoom;
    const x = painted.position.x * factor - scroll.x;
    const y = painted.position.y * factor - scroll.y;
    return `translate(${x}px, ${y}px) scale(${factor})`;
  });
  const sheetSize = $derived(status.type === 'ready' && status.session.type === 'sheets'
    ? status.session.size(page) : null);
  let elapsed = $state<number>();
  const start = performance.now();

  $effect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let opened: PreviewSession | undefined;
    const type = format;
    status = { type: 'loading' };
    drawing = 'loading';
    elapsed = undefined;
    page = 0;
    zoom = 1;
    zooming = false;
    painted = undefined;
    scrollRequest++;
    scroll = { x: 0, y: 0 };
    void readOfficePackage(url, type, signal, (progress) => {
      if (!signal.aborted) status = { type: 'downloading', progress };
    })
      .then((bytes) => {
        signal.throwIfAborted();
        status = { type: 'loading' };
        return openBetterOffice(type, bytes, signal);
      })
      .then((session) => {
        if (signal.aborted) session.dispose();
        else {
          opened = session;
          status = { type: 'ready', session };
        }
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        status = { type: 'error', reason: error instanceof OfficePreviewLimit ? 'limit' : 'failed' };
        if (!(error instanceof OfficePreviewLimit)) console.error('BetterOffice 打开失败', error);
      });
    return () => {
      controller.abort();
      opened?.dispose();
    };
  });

  $effect(() => {
    if (status.type !== 'ready' || status.session.type !== 'sheets' || !canvas || !viewportWidth || !viewportHeight || zooming) return;
    const session = status.session;
    const target = canvas;
    const index = page;
    const width = viewportWidth;
    const height = viewportHeight;
    const magnification = zoom;
    const position = scroll;
    const controller = new AbortController();
    const { signal } = controller;
    const animationFrame = requestAnimationFrame(() => void draw());
    async function draw() {
      try {
        await paintCanvasFrame(target, sheetFrame(session), () => magnification, signal);
        painted = { zoom: magnification, position };
        drawing = 'ready';
        markFirstPaint();
      } catch (error: unknown) {
        if (signal.aborted) return;
        console.error('BetterOffice 渲染失败', error);
        drawing = 'error';
      }
    }
    function sheetFrame(session: Extract<PreviewSession, { type: 'sheets' }>) {
      const size = session.size(index);
      return session.frame(index, {
        x: position.x / magnification,
        y: position.y / magnification,
        width: Math.min(width / magnification, Math.max(1, size.width)),
        height: Math.min(height / magnification, Math.max(1, size.height)),
      });
    }
    return () => {
      controller.abort();
      cancelAnimationFrame(animationFrame);
    };
  });

  function markFirstPaint() {
    elapsed ??= Math.round(performance.now() - start);
  }

  function selectSheet(next: number) {
    page = next;
    drawing = 'loading';
    painted = undefined;
    scrollRequest++;
    viewport?.scrollTo(0, 0);
    scroll = { x: 0, y: 0 };
  }

  function applySheetZoom(step: ZoomStep) {
    const element = viewport;
    if (!element || !sheetSize) return;
    const next = officeZoom(zoom * step.factor);
    const point = scaledScrollPoint({ x: element.scrollLeft, y: element.scrollTop }, next / zoom, step.from, step.to);
    zoom = next;
    const request = ++scrollRequest;
    void tick().then(() => {
      if (request !== scrollRequest || viewport !== element) return;
      element.scrollTo({ left: point.x, top: point.y, behavior: 'instant' });
      scroll = { x: element.scrollLeft, y: element.scrollTop };
    });
  }

  const zoomOptions = { zoom: () => zoom, apply: applySheetZoom, active: (value: boolean) => { zooming = value; } };
</script>

<div class="flex h-full min-h-0 flex-col" data-office-engine="betteroffice" data-office-first-render-ms={elapsed}>
  {#if status.type === 'ready' && status.session.type === 'sheets'}
    <WorksheetTabs names={status.session.names} index={page} onChange={selectSheet} />
  {/if}
  {#if status.type === 'ready' && status.session.type === 'pages'}
    <PagedCanvasPreview session={status.session} {title} onFirstPaint={markFirstPaint} />
  {:else}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (工作表可用键盘滚动和缩放) -->
    <div class="relative min-h-0 flex-1 overflow-auto [overflow-anchor:none] [touch-action:pan-x_pan-y]"
      role="region" aria-label={title} tabindex={sheetSize ? 0 : undefined} aria-keyshortcuts={sheetSize ? '+ - 0' : undefined}
      use:viewportZoom={zoomOptions} bind:this={viewport} bind:clientWidth={viewportWidth} bind:clientHeight={viewportHeight}
    onscroll={(event) => {
      if (sheetSize) scroll = { x: event.currentTarget.scrollLeft, y: event.currentTarget.scrollTop };
    }}>
    {#if status.type === 'error'}
      <p role="alert" class="p-6 text-center text-sm text-text-secondary">
        {status.reason === 'limit' ? m.office_preview_limit() : m.office_preview_failed()}
      </p>
    {:else if status.type === 'downloading'}
      <DownloadProgress label={m.office_preview_downloading()} progress={status.progress} />
    {:else if status.type === 'loading'}
      <p role="status" class="p-6 text-center text-sm text-text-muted">{m.office_preview_loading()}</p>
    {:else}
      {#if drawing === 'loading'}
        <p role="status" class="p-6 text-center text-sm text-text-muted">{m.office_preview_loading()}</p>
      {:else if drawing === 'error'}
        <p role="alert" class="p-6 text-center text-sm text-text-secondary">{m.office_preview_failed()}</p>
      {/if}
      {#if sheetSize}
        <div class="overflow-clip" style:width={`${sheetSize.width * zoom}px`} style:height={`${sheetSize.height * zoom}px`}>
          <canvas bind:this={canvas} aria-label={title} class:hidden={drawing !== 'ready'}
            style:transform={sheetTransform} class="sticky top-0 left-0 block origin-top-left bg-white"></canvas>
        </div>
      {/if}
    {/if}
    </div>
  {/if}
</div>

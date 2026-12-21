<script lang="ts">
  import { onMount } from 'svelte';
  import * as m from '../paraglide/messages.js';

  let {
    url,
    title = 'PDF preview',
  }: {
    url: string;
    title?: string;
  } = $props();

  /**
   * Android WebView 仍缺少部分现代运行时能力，这里补 Promise.withResolvers。
   */
  function applyHacks() {
    if (typeof window === 'undefined') return;
    if (typeof Promise.withResolvers === 'undefined') {
      // @ts-expect-error - Polyfill for older environments
      Promise.withResolvers = function () {
        let resolve, reject;
        const promise = new Promise((res, rej) => {
          resolve = res;
          reject = rej;
        });
        return { promise, resolve, reject };
      };
    }
  }

  // 使用同版本的 legacy 构建以兼容 Android WebView。
  type PdfjsModule = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

  let pdfjsPromise: Promise<PdfjsModule> | null = null;

  /**
   * pdfjs 只在真正要渲染 PDF 时才加载。
   *
   * 之前是顶层静态 import，于是 git 插件（默认启用）一启动就把整个 pdfjs
   * 拖进首屏，实测占启动 JS 的三成，而绝大多数会话根本不会打开 PDF。
   *
   * 顺带修正了一个时序问题：静态 import 会被提升，pdfjs 求值发生在
   * applyHacks() 之前，Promise.withResolvers 的补丁实际上是晚到的。
   * 改成动态加载后，polyfill 才真正赶在 pdfjs 求值之前打上。
   */
  function loadPdfjs(): Promise<PdfjsModule> {
    pdfjsPromise ??= (async () => {
      applyHacks();
      const [lib, worker] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.mjs?url'),
      ]);
      // Worker 必须走本地打包产物，不能依赖外部 CDN。
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    })();
    return pdfjsPromise;
  }

  let container = $state<HTMLDivElement | null>(null);
  let loading = $state(true);
  let errorMessage = $state<string | null>(null);
  let renderRequestId = 0;
  let lastRenderedUrl = '';

  async function renderPdf(targetUrl: string) {
    renderRequestId += 1;
    const requestId = renderRequestId;
    loading = true;
    errorMessage = null;

    const host = container;
    if (!host) {
      loading = false;
      return;
    }
    host.replaceChildren();

    try {
      const pdfjsLib = await loadPdfjs();
      if (requestId !== renderRequestId) return;

      const loadingTask = pdfjsLib.getDocument({
        url: targetUrl,
        disableRange: false,
        disableAutoFetch: false,
      });

      const pdfDocument = await loadingTask.promise;
      if (requestId !== renderRequestId) {
        void pdfDocument.cleanup();
        return;
      }

      const hostWidth = host.clientWidth || 800;
      let hasRenderedFirstPage = false;

      for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
        const page = await pdfDocument.getPage(pageNumber);
        if (requestId !== renderRequestId) break;

        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.min(2, hostWidth / baseViewport.width);
        const viewport = page.getViewport({ scale });

        const canvas = window.document.createElement('canvas');
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas context unavailable');

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        // 去掉所有圆角、边框和阴影
        canvas.className = 'w-full bg-white mb-4';

        const pageWrapper = window.document.createElement('div');
        pageWrapper.className = 'flex flex-col';

        const pageLabel = window.document.createElement('div');
        pageLabel.className =
          'text-[9px] font-bold text-text-muted uppercase tracking-[0.2em] py-2 px-4 bg-bg-secondary border-b border-border-primary';
        pageLabel.textContent = m.git_pdf_page({ page: pageNumber, total: pdfDocument.numPages });

        pageWrapper.append(pageLabel, canvas);
        host.append(pageWrapper);

        await page.render({
          canvas,
          canvasContext: context,
          viewport,
        }).promise;

        if (!hasRenderedFirstPage && requestId === renderRequestId) {
          // 预览体验以“第一页可见”为准，不要等整份 PDF 全部页渲染完成才关闭 loading，
          // 否则会出现上方还在 Loading、下方其实已经显示出页面的回归问题。
          hasRenderedFirstPage = true;
          loading = false;
        }
      }

      if (requestId === renderRequestId) {
        lastRenderedUrl = targetUrl;
        if (!hasRenderedFirstPage) {
          loading = false;
        }
      }
    } catch (error) {
      console.error('Failed to render PDF preview', error);
      if (requestId === renderRequestId) {
        // 底层错误只进日志，界面统一展示本地化提示。
        errorMessage = m.git_pdf_render_failed();
        loading = false;
      }
    }
  }

  onMount(() => {
    if (url) void renderPdf(url);
  });

  $effect(() => {
    if (container && url && url !== lastRenderedUrl) {
      void renderPdf(url);
    }
  });
</script>

<div class="h-full overflow-auto bg-bg-primary">
  {#if loading}
    <div class="flex min-h-[60vh] flex-col items-center justify-center gap-4">
      <div
        class="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent"
      ></div>
      <div class="text-xs font-bold tracking-widest text-text-muted uppercase">
        {m.git_pdf_loading()}
      </div>
    </div>
  {:else if errorMessage}
    <div
      class="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center text-sm text-danger"
    >
      <p>{errorMessage}</p>
      <button
        class="rounded-xl bg-danger/10 px-4 py-2 text-[10px] font-bold tracking-widest text-danger uppercase"
        onclick={() => void renderPdf(url)}>{m.git_retry()}</button
      >
    </div>
  {/if}

  <div bind:this={container} class="flex w-full flex-col"></div>
</div>

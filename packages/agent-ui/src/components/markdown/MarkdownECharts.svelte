<script lang="ts">
  import type { EChartsType } from 'echarts';
  import { readEChartsOption } from '../../markdown/echartsOption.js';
  import * as m from '../../paraglide/messages.js';

  let { source }: { source: string } = $props();
  let container = $state<HTMLDivElement>();
  let renderStatus = $state<'loading' | 'ready' | 'invalid' | 'unsupported' | 'failed'>('loading');

  $effect(() => {
    const element = container;
    if (!element) return;
    const parsed = readEChartsOption(source);
    if (parsed.kind !== 'ready') {
      renderStatus = parsed.kind;
      return;
    }

    renderStatus = 'loading';
    let active = true;
    let chart: EChartsType | undefined;
    let sizeObserver: ResizeObserver | undefined;
    let themeObserver: MutationObserver | undefined;
    const root = element.ownerDocument.documentElement;
    const theme = () => (root.classList.contains('dark') ? 'dark' : 'default');

    // 只在完整图表出现时加载 ECharts；普通聊天不下载图表引擎。
    void import('echarts')
      .then(({ init }) => {
        if (!active) return;
        const resize = () => {
          if (!active || element.clientWidth <= 0 || element.clientHeight <= 0) return;
          if (chart) {
            if (
              chart.getWidth() !== element.clientWidth ||
              chart.getHeight() !== element.clientHeight
            ) {
              chart.resize();
            }
            return;
          }
          try {
            chart = init(element, theme(), { renderer: 'canvas' });
            chart.setOption({
              aria: { enabled: true },
              backgroundColor: 'transparent',
              ...parsed.option,
              // 限制首次绘制的开销，并尊重系统的减少动态效果。
              ...(matchMedia('(prefers-reduced-motion: reduce)').matches
                ? { animation: false }
                : {}),
            });
            renderStatus = 'ready';
          } catch {
            chart?.dispose();
            chart = undefined;
            sizeObserver?.disconnect();
            renderStatus = 'failed';
          }
        };
        sizeObserver = new ResizeObserver(resize);
        sizeObserver.observe(element);
        let currentTheme = theme();
        themeObserver = new MutationObserver(() => {
          const nextTheme = theme();
          if (nextTheme === currentTheme) return;
          currentTheme = nextTheme;
          chart?.setTheme(nextTheme);
        });
        themeObserver.observe(root, { attributes: true, attributeFilter: ['class'] });
        resize();
      })
      .catch(() => {
        if (active) renderStatus = 'failed';
      });
    return () => {
      active = false;
      sizeObserver?.disconnect();
      themeObserver?.disconnect();
      chart?.dispose();
    };
  });
</script>

<div class="relative min-w-0">
  <div bind:this={container} class="h-64 w-full min-w-0 sm:h-80"></div>
  {#if renderStatus !== 'ready'}
    <p
      class="pointer-events-none absolute inset-0 m-0 grid place-content-center px-4 text-center text-sm text-text-tertiary"
      role="status"
    >
      {renderStatus === 'loading'
        ? m.echarts_loading()
        : renderStatus === 'invalid'
          ? m.echarts_invalid()
          : renderStatus === 'unsupported'
            ? m.echarts_unsupported()
            : m.echarts_failed()}
    </p>
  {/if}
</div>

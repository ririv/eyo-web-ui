<script lang="ts">
  import { mergeSvgFrame, parseSvgMarkup } from '../../markdown/svgMarkup.js';
  import * as m from '../../paraglide/messages.js';

  let {
    source,
    streaming = false,
    inline = false,
  }: { source: string; streaming?: boolean; inline?: boolean } = $props();

  const STREAM_RENDER_INTERVAL_MS = 120;
  const FADE_IN_MS = 240;
  const BLOCK_STYLE =
    ':host{display:block;color:inherit}svg{display:block;max-width:100%;height:auto;margin:0 auto}svg:not([width]){width:100%}';
  // 未指定尺寸的行内图形按图标处理，跟随文字大小。
  const INLINE_STYLE =
    ':host{display:inline-block;vertical-align:-0.125em;color:inherit}svg{display:block;max-width:100%}svg:not([width]):not([height]){width:auto;height:1em}';

  let host = $state<HTMLElement>();
  let renderStatus = $state<'empty' | 'ready' | 'invalid'>('empty');
  let lastRenderAt = 0;
  // 只有经历过流式帧的图形才做增量合并和入场过渡；历史消息直接整体挂载。
  let streamedFrames = false;
  let mounted: SVGSVGElement | null = null;

  function render(root: ShadowRoot, done: boolean) {
    const svg = parseSvgMarkup(source, !done);
    if (svg && mounted?.getRootNode() === root && streamedFrames) {
      fadeIn(mergeSvgFrame(mounted, svg));
      renderStatus = 'ready';
    } else if (svg) {
      const style = document.createElement('style');
      style.textContent = inline ? INLINE_STYLE : BLOCK_STYLE;
      root.replaceChildren(style, svg);
      mounted = svg;
      if (!done) fadeIn([svg]);
      renderStatus = 'ready';
    } else if (done) {
      root.replaceChildren();
      mounted = null;
      renderStatus = 'invalid';
    }
    // 流式片段还没有完整的根标签时保留上一帧。
    if (!done) streamedFrames = true;
    lastRenderAt = performance.now();
  }

  function fadeIn(elements: Element[]) {
    if (!elements.length || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const element of elements) {
      element.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_IN_MS, easing: 'ease-out' });
    }
  }

  $effect(() => {
    const element = host;
    if (!element) return;
    // Shadow DOM 隔离图内 <style> 和 id，避免影响正文或与其他图形冲突。
    const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' });
    const done = !streaming;
    void source;
    void inline;
    const wait = done ? 0 : Math.max(0, lastRenderAt + STREAM_RENDER_INTERVAL_MS - performance.now());
    if (wait === 0) {
      render(root, done);
      return;
    }
    const timer = setTimeout(() => render(root, done), wait);
    return () => clearTimeout(timer);
  });
</script>

{#if inline}
  <span bind:this={host} class="selectable-content"></span>
{:else}
  <div class="selectable-content my-3">
    <div bind:this={host} class:hidden={renderStatus !== 'ready'}></div>
    {#if renderStatus === 'empty'}
      <p class="m-0 text-sm text-text-tertiary" role="status">{m.svg_receiving()}</p>
    {:else if renderStatus === 'invalid'}
      <p class="m-0 text-sm text-text-tertiary" role="alert">{m.svg_invalid()}</p>
    {/if}
  </div>
{/if}

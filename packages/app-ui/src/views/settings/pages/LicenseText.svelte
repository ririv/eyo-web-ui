<script lang="ts">
  import { onMount } from 'svelte';
  import type { LicenseTextChunk } from './licenseTextChunks';

  let { chunks }: { chunks: readonly LicenseTextChunk[] } = $props();
  const BLOCKS_PER_FRAME = 4;
  let rendered = $state(BLOCKS_PER_FRAME);

  onMount(() => {
    let frame = 0;
    function append() {
      rendered = Math.min(chunks.length, rendered + BLOCKS_PER_FRAME);
      if (rendered < chunks.length) frame = requestAnimationFrame(append);
    }
    // 批量挂载也适用于 iOS 17；支持 content-visibility 的 WebView 额外跳过屏外排版。
    if (rendered < chunks.length) frame = requestAnimationFrame(append);
    return () => cancelAnimationFrame(frame);
  });
</script>

<pre class="selectable-content whitespace-pre-wrap font-mono text-xs leading-relaxed text-text-secondary [overflow-wrap:anywhere]">{#each chunks.slice(0, rendered) as chunk}<span class="license-text-chunk" style:--notice-lines={chunk.lines}>{chunk.text}</span>{/each}</pre>

<style>
  .license-text-chunk {
    display: block;
    contain: layout style;
    content-visibility: auto;
    contain-intrinsic-block-size: auto calc(var(--notice-lines) * 1lh);
  }
</style>

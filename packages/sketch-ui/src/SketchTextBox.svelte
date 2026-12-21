<script lang="ts">
  import { onMount } from 'svelte';
  import {
    SKETCH_TEXT_FAMILY,
    SKETCH_TEXT_INSET,
    SKETCH_TEXT_LINE_HEIGHT,
    type sketchTextFrame,
  } from './sketchTextFrame';

  let {
    frame,
    visibleFontSize,
    color,
    label,
    text = $bindable(),
    onCommit,
  }: {
    frame: ReturnType<typeof sketchTextFrame>;
    visibleFontSize: number;
    color: string;
    label: string;
    text: string;
    onCommit: () => void;
  } = $props();

  let textarea = $state<HTMLTextAreaElement>();
  // 编辑控件字号至少 16px；用等比变换维持实际绘制尺寸。
  const inputFontSize = $derived(Math.max(16, visibleFontSize));
  const inputScale = $derived(visibleFontSize / inputFontSize);

  onMount(() => textarea?.focus({ preventScroll: true }));
</script>

<div
  class="text-box absolute z-20"
  data-sketch-text-box
  style:left={frame.x - SKETCH_TEXT_INSET + 'px'}
  style:top={frame.y - SKETCH_TEXT_INSET + 'px'}
  style:width={frame.width + SKETCH_TEXT_INSET * 2 + 'px'}
  style:height={frame.height + SKETCH_TEXT_INSET * 2 + 'px'}
>
  <textarea
    bind:this={textarea}
    bind:value={text}
    aria-label={label}
    wrap="off"
    class="editing selectable-content absolute resize-none border-none bg-transparent p-0 outline-none"
    style:left={SKETCH_TEXT_INSET + 'px'}
    style:top={SKETCH_TEXT_INSET + 'px'}
    style:font-size={inputFontSize + 'px'}
    style:font-family={SKETCH_TEXT_FAMILY}
    style:line-height={SKETCH_TEXT_LINE_HEIGHT}
    style:width={frame.width / inputScale + 'px'}
    style:height={frame.height / inputScale + 'px'}
    style:transform={'scale(' + inputScale + ')'}
    style:color
    onkeydown={(event) => {
      if (event.isComposing || event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      onCommit();
    }}></textarea>
</div>

<style>
  .text-box {
    outline: 1.5px dashed #2865f5;
  }
  .editing {
    caret-color: currentColor;
    overflow: hidden;
    transform-origin: top left;
  }
</style>

<script lang="ts">
  import { longPress } from '@ririv/shared-kit';
  import type { Snippet } from 'svelte';
  import { useMessageQuote } from '../../host.js';
  import MessageTextSelection from './MessageTextSelection.svelte';
  import { messageWordRangeAt } from './messageTextRange.js';

  let {
    children,
  }: {
    children: Snippet;
  } = $props();

  const getQuoteHandler = useMessageQuote();
  let body = $state<HTMLDivElement>();
  let selected = $state.raw<Range | null>(null);

  function isTextSurface(target: EventTarget | null) {
    return target instanceof Element && target.closest('.selectable-content') !== null &&
      target.closest('button:not(.dictionary-term), input, textarea, [role="button"], [contenteditable], img, video') === null;
  }

  function preparePointer(event: PointerEvent) {
    // 在浏览器启动原生选区前停用它；下次鼠标按下时恢复原生拖选。
    event.currentTarget instanceof HTMLElement && event.currentTarget.toggleAttribute('data-managed-touch-selection',
      (event.pointerType === 'touch' || event.pointerType === 'pen') && isTextSurface(event.target));
  }
</script>

<div class="group/message relative flex w-full min-w-0 flex-col items-start">
  <div
    bind:this={body}
    role="group"
    class="managed-message-body w-full max-w-full min-w-0 bg-transparent break-words text-text-primary"
    onpointerdowncapture={preparePointer}
    use:longPress={{
      contextMenu: 'long-press-only',
      shouldStart: (event) => isTextSurface(event.target),
      onLongPress: ({ target, x, y }) => {
        const range = messageWordRangeAt(target, x, y);
        if (range) selected = range;
      },
    }}
  >
    {@render children()}
  </div>
  {#if selected && body}
    {@const initialRange = selected}
    {#key selected}
      <MessageTextSelection
        bubble={body}
        {initialRange}
        openedBy="long-press"
        onQuote={getQuoteHandler?.()}
        onClose={() => { if (selected === initialRange) selected = null; }}
      />
    {/key}
  {/if}
</div>

<style>
  .managed-message-body:global([data-managed-touch-selection]) :global(.selectable-content) {
    -webkit-user-select: none;
    user-select: none;
  }
</style>

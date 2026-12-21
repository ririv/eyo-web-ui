<script lang="ts">
  import Tag from '$lib/components/controls/Tag.svelte';
  import type { ActiveConversationReferenceGuide } from '$lib/navigation/conversationReferenceDrag.svelte';

  let { gesture, onPreviewEnd }: {
    gesture: ActiveConversationReferenceGuide;
    onPreviewEnd: (id: number) => void;
  } = $props();
  const marker = $props.id();
  const reveal = `${marker}-reveal`;
  const guide = $derived(gesture.guide);
  const path = $derived(guide ? pathBetween(guide) : '');

  function pathBetween({ from, to, entry }: NonNullable<ActiveConversationReferenceGuide['guide']>) {
    const width = to.x - from.x;
    const firstX = from.x + width * 0.55;
    const lastControl = entry === 'left'
      ? `${to.x - width * 0.3} ${to.y}`
      : `${to.x} ${from.y + (to.y - from.y) * 0.45}`;
    return `M ${from.x} ${from.y} C ${firstX} ${from.y}, ${lastControl}, ${to.x} ${to.y}`;
  }

  $effect(() => {
    if (gesture.type !== 'preview') return;
    const id = gesture.id;
    const timer = setTimeout(() => onPreviewEnd(id), 1300);
    return () => clearTimeout(timer);
  });
</script>

<div aria-hidden="true" class="pointer-events-none fixed inset-0 z-[80]"
  data-conversation-reference-preview={gesture.type === 'preview' ? '' : undefined}>
  {#if guide}
    {#key guide}
    <svg class="absolute inset-0 size-full text-accent/85" fill="none" data-conversation-reference-guide
      class:invisible={gesture.type === 'dragging' && gesture.target !== null}
      class:reference-preview={gesture.type === 'preview'}>
      <defs>
        <marker id={marker} viewBox="0 0 12 12" refX="10" refY="6" markerWidth="12" markerHeight="12" markerUnits="userSpaceOnUse" orient="auto">
          <path d="M 4 1 L 10 6 L 4 11" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
        </marker>
        <mask id={reveal} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
          <path d={path} class="reference-draw" pathLength="1" stroke="white" stroke-width="20"
            stroke-linecap="round" stroke-dasharray="1" />
        </mask>
      </defs>
      <path
        d={path}
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-dasharray="5 5"
        marker-end={`url(#${marker})`}
        mask={`url(#${reveal})`}
      />
    </svg>
    {/key}
  {/if}
  {#if gesture.type === 'dragging'}
    <div
      class="absolute top-0 left-0 max-w-52 truncate rounded-control bg-surface shadow-md"
      style:transform={`translate(calc(${gesture.point.x}px - 50%), calc(${gesture.point.y}px - 100% - 8px))`}
    >
      <Tag
        variant="conversation"
        label={gesture.reference.title}
        class="inline-flex max-w-full items-center rounded-md px-1.5 py-0.5 align-baseline whitespace-nowrap font-normal select-none text-[13px]"
      />
    </div>
  {/if}
</div>

<style>
  /* 用遮罩沿路径揭开虚线，线型与箭头保持不变。 */
  .reference-draw {
    animation: reference-draw 300ms ease-out both;
  }
  .reference-preview {
    animation: reference-preview 1250ms ease-out both;
  }
  @keyframes reference-draw {
    from { stroke-dashoffset: 1; }
    to { stroke-dashoffset: 0; }
  }
  @keyframes reference-preview {
    0%, 76% { opacity: 1; }
    100% { opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .reference-draw, .reference-preview { animation: none; }
  }
</style>

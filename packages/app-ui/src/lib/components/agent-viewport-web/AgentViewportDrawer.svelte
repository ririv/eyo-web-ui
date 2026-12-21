<script lang="ts">
  import { onMount, type Snippet } from 'svelte';

  let {
    expanded,
    height,
    duration,
    onMeasure,
    children,
  }: {
    expanded: boolean;
    height: number | null;
    duration: number;
    onMeasure: (height: number) => void;
    children: Snippet;
  } = $props();
  let element: HTMLDivElement;
  let content: HTMLDivElement;
  let naturalHeight = $state(0);
  const visibleHeight = $derived(height ?? (expanded ? naturalHeight : 0));

  export function getHeight() {
    return element.offsetHeight;
  }

  onMount(() => {
    const measure = () => {
      naturalHeight = content.offsetHeight + 1;
      onMeasure(naturalHeight);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    measure();
    return () => observer.disconnect();
  });
</script>

<!-- 跟手、松手和普通点击共用同一个高度属性；卸掉跟手值时仍保持明确的零高，不触发第二段退场。 -->
<div
  bind:this={element}
  class="flex min-h-0 shrink-0 flex-col justify-end overflow-hidden border-b border-border-subtle"
  style:height={`${visibleHeight}px`}
  style:border-bottom-width={visibleHeight === 0 ? '0px' : '1px'}
  style:transition={duration > 0 ? `height ${duration}ms ease-out` : 'none'}
  inert={visibleHeight === 0}
  aria-hidden={visibleHeight === 0}
>
  <div bind:this={content} class="flex shrink-0 flex-col">
    {@render children()}
  </div>
</div>

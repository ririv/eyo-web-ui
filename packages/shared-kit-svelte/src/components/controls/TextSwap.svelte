<script lang="ts">
  import { onMount } from 'svelte';
  import { cubicInOut } from 'svelte/easing';
  import { useMediaQuery } from '../../lib/hooks/useMediaQuery.svelte';

  let {
    text,
    swapKey,
    duration = 350,
    class: className = '',
    textClass = '',
  }: {
    text: string;
    /** 只有标识变化才播放；同一标识下直接更新文字。 */
    swapKey: string | number;
    duration?: number;
    class?: string;
    textClass?: string;
  } = $props();
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const current = $derived({ swapKey, text, textClass });
  let mounted = false;
  onMount(() => {
    mounted = true;
  });

  function morphLine(_node: Element, offset: number) {
    return {
      duration: mounted && !reduceMotion.matches ? duration : 0,
      easing: cubicInOut,
      css: (t: number, u: number) =>
        `opacity: ${t}; transform: translateY(${offset * u}px) scale(${1 - 0.025 * u});`,
    };
  }
</script>

<span class="sr-only">{text}</span>
<!-- 新旧文字叠在同一行；动画只影响视觉层，辅助技术读取当前文本。 -->
<span class="grid min-w-0 grid-cols-1 grid-rows-1 {className}" aria-hidden="true">
  {#each [current] as line (line.swapKey)}
    <span
      class="text-swap-line col-start-1 row-start-1 w-fit min-w-0 max-w-full origin-left truncate {line.textClass}"
      title={line.text}
      in:morphLine={3}
      out:morphLine={-3}
    >{line.text}</span>
  {/each}
</span>

<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { createMorph, type Morph } from 'morphicons/dom';

  let {
    path,
    class: className = '',
  }: {
    /** 24×24 坐标系中的闭合轮廓，使用 currentColor 填充。 */
    path: string;
    class?: string;
  } = $props();

  const initialPath = untrack(() => path);
  let targetPath = initialPath;
  let element = $state<SVGPathElement>();
  let morph: Morph | undefined;

  $effect(() => {
    if (!element || targetPath === path) return;
    morph ??= createMorph(element, targetPath, { reducedMotion: 'user' });
    targetPath = path;
    morph.morphTo(targetPath, { stiffness: 1500, damping: 78 });
  });

  onDestroy(() => morph?.destroy());
</script>

<svg class={className} width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
  <path bind:this={element} d={initialPath} />
</svg>

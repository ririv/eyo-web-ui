<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';

  let { expanded, size, duration }: { expanded: boolean; size: number; duration: number } = $props();
  const target = $derived(expanded ? 1 : 0);
  const opening = new Tween(untrack(() => target), { easing: cubicOut });

  $effect(() => {
    const next = target;
    if (duration === 0 || untrack(() => opening.target) !== next) {
      void opening.set(next, { duration });
    }
  });
  onDestroy(() => {
    if (opening.current !== opening.target) void opening.set(opening.target, { duration: 0 });
  });

  const shape = $derived.by(() => {
    const progress = opening.current;
    const at = (closed: number, open: number) =>
      Math.round((closed + (open - closed) * progress) * 1000) / 1000;
    const frontCorner = `${at(22, 21.94)} ${at(8, 12.5)}`;
    // 底边为铰链。前盖上沿从背板后整片翻出，左右端不横向拉伸。
    return {
      body: [
        `M${frontCorner}L${at(22, 20.4)} ${at(18, 18.5)}`,
        `C${at(22, 20.17)} ${at(19.1, 19.38)} ${at(21.1, 19.37)} 20 ${at(20, 18.45)} 20`,
        `H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H${at(20, 18)}a2 2 0 0 1 2 2v${at(0, 2)}`,
      ].join(' '),
      lid: `M6 ${at(9.5, 14)}l1.5-2.9a2 2 0 0 1 1.74-1.1H20a2 2 0 0 1 1.94 2.5`,
      lidOpacity: Math.min(1, progress * 2.5),
    };
  });
</script>

<svg
  class="sidebar-folder-icon"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={shape.body} />
  <path d={shape.lid} opacity={shape.lidOpacity} />
</svg>

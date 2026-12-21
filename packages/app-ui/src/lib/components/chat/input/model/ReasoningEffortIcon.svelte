<script lang="ts">
  import type { ReasoningEffort } from '@ririv/codex-api-adapter';
  import { onDestroy } from 'svelte';
  import { Tween, prefersReducedMotion } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';

  let {
    effort,
    options,
    size = 18,
  }: {
    effort: ReasoningEffort | null;
    options: ReasoningEffort[];
    size?: number;
  } = $props();

  /**
   * 仪表盘是半圆，按实际描边范围（x 2–18、y 6–15.1）裁出正方形视窗并垂直居中，
   * 避免图标在 20×20 画布里只占中下部、顶部留出空隙。
   */
  const VIEW_BOX = '2 2.6 16 16';

  const reasoningLevels = $derived(options.filter((option) => option !== 'none'));
  let selectedIndex = $derived(effort === null ? -1 : options.indexOf(effort));
  let selectedRatio = $derived(selectedIndex < 0 ? null : effortRatio(options[selectedIndex]));
  const animatedRatio = new Tween(0, { duration: 160, easing: cubicOut });
  let hasResolvedValue = false;
  // 首次展示直接落位；之后只对角度比例插值，指针始终沿半圆转动，不在两端之间走直线。
  $effect(() => {
    const ratio = selectedRatio;
    const duration = !hasResolvedValue || ratio === null || prefersReducedMotion.current ? 0 : 160;
    hasResolvedValue = ratio !== null;
    void animatedRatio.set(ratio ?? 0, { duration });
  });
  onDestroy(() => void animatedRatio.set(animatedRatio.current, { duration: 0 }));

  let needle = $derived(selectedRatio === null ? null : pointOnGauge(animatedRatio.current, 3.8));
  let progressArc = $derived(
    selectedRatio === null || animatedRatio.current === 0
      ? null
      : gaugeArcPath(animatedRatio.current),
  );

  function pointOnGauge(ratio: number, radius: number) {
    const angle = Math.PI * (1 - ratio);
    return {
      x: 10 + Math.cos(angle) * radius,
      y: 14 - Math.sin(angle) * radius,
    };
  }

  function effortRatio(option: ReasoningEffort) {
    // none 是关闭思考的零位，不占用强度档位；minimal／low 等仍从第一档开始。
    if (option === 'none') return 0;
    return (reasoningLevels.indexOf(option) + 1) / reasoningLevels.length;
  }

  function gaugeArcPath(ratio: number) {
    const end = pointOnGauge(ratio, 7);
    return `M3 14A7 7 0 0 1 ${end.x} ${end.y}`;
  }
</script>

<svg
  width={size}
  height={size}
  viewBox={VIEW_BOX}
  fill="none"
  aria-hidden="true"
  class="block shrink-0"
>
  <path
    d="M3 14a7 7 0 0 1 14 0"
    stroke="currentColor"
    stroke-width="1.4"
    stroke-linecap="round"
    opacity="0.2"
  />
  {#if progressArc}
    <path d={progressArc} stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
  {/if}
  <!-- 走过的档位由进度弧表示，只在指针前方保留圆点。 -->
  {#each options as option (option)}
    {@const ratio = effortRatio(option)}
    {@const dot = pointOnGauge(ratio, 7)}
    {#if selectedRatio === null || ratio > animatedRatio.current}
      <circle data-effort-stop={option} cx={dot.x} cy={dot.y} r="0.85" fill="currentColor" opacity="0.28" />
    {/if}
  {/each}
  {#if needle}
    <line
      x1="10"
      y1="14"
      x2={needle.x}
      y2={needle.y}
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    />
    <circle cx="10" cy="14" r="1.1" fill="currentColor" />
  {/if}
</svg>

<script lang="ts">
  import { backOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade, scale } from 'svelte/transition';
  import { SvgIcon, subagentRobotIconUrl } from '@ririv/icons';

  let {
    running = false,
    waiting = false,
    colorClass = 'text-text-secondary',
  }: {
    running?: boolean;
    waiting?: boolean;
    /** 机器人与运行弧共用前景色；等待处理的状态点单独着色。 */
    colorClass?: string;
  } = $props();
</script>

<span
  class="relative inline-flex size-4 shrink-0 items-center justify-center {colorClass}"
  aria-hidden="true"
>
  <SvgIcon src={subagentRobotIconUrl} size={16} />
  {#if running}
    <!-- 运行弧向外延伸 2px，只影响绘制，不撑大占位。 -->
    <svg
      class="absolute -top-0.5 -left-0.5 size-5"
      viewBox="0 0 24 24"
      fill="none"
      transition:fade={{ duration: prefersReducedMotion.current ? 0 : 150 }}
    >
      <circle cx="12" cy="12" r="11" stroke="currentColor" stroke-width="1.5" opacity="0.18" />
      <circle
        class="origin-center animate-spin [transform-box:fill-box] motion-reduce:animate-none"
        cx="12"
        cy="12"
        r="11"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-dasharray="17 52.1"
      />
    </svg>
  {/if}
  {#if waiting}
    <!-- 只在进入待处理时轻弹一次，黄点常亮但不循环打扰。 -->
    <span
      class="absolute -right-0.5 -bottom-0.5 size-2 rounded-full bg-warning ring-2 ring-bg-primary"
      in:scale={{ start: 0.45, duration: prefersReducedMotion.current ? 0 : 220, easing: backOut }}
      out:fade={{ duration: prefersReducedMotion.current ? 0 : 110 }}
    ></span>
  {/if}
</span>

<script lang="ts">
  import { onMount } from 'svelte';

  // 缓慢旋转的能力词云。鼠标移入、手指按住或键盘聚焦时，该词停住并浮到最前。
  // 传入 onSelect 时每个词是可点击按钮；不传时为纯装饰，不进入无障碍树。
  // neutral 为中性灰；colorful 按顺序循环使用彩色渐变，供需要更活泼氛围的场景使用。
  type CloudTone = 'neutral' | 'colorful';
  let {
    labels,
    tone,
    onSelect,
  }: { labels: string[]; tone: CloudTone; onSelect?: (index: number) => void } = $props();

  const COLORFUL_STYLES = [
    'from-accent/10 to-accent/20 text-accent',
    'from-rose-500/10 to-rose-600/10 text-rose-600 dark:text-rose-400',
    'from-green-500/10 to-green-600/10 text-green-600 dark:text-green-400',
    'from-purple-500/10 to-purple-600/10 text-purple-600 dark:text-purple-400',
    'from-amber-500/10 to-amber-600/10 text-amber-600 dark:text-amber-400',
    'from-indigo-500/10 to-indigo-600/10 text-indigo-600 dark:text-indigo-400',
    'from-cyan-500/10 to-cyan-600/10 text-cyan-600 dark:text-cyan-400',
    'from-teal-500/10 to-teal-600/10 text-teal-600 dark:text-teal-400',
  ];

  function toneClass(index: number): string {
    return tone === 'colorful'
      ? `bg-gradient-to-br ${COLORFUL_STYLES[index % COLORFUL_STYLES.length]}`
      : 'text-text-tertiary';
  }

  interface CloudNode {
    label: string;
    baseY: number;
    baseRadius: number;
    baseTheta: number;
    x: number;
    y: number;
    scale: number;
    opacity: number;
    zIndex: number;
  }

  const GLOBE_RADIUS = 130;
  const PERSPECTIVE = 3000;
  const ROTATION_SPEED_Y = 0.0015;
  const ROTATION_SPEED_X = 0.0005;
  // 固定倾角，让静止（减少动态效果）时也能看出球面
  const STATIC_TILT = 0.1;

  let step = $state(0);
  let pointerIndex = $state<number | null>(null);
  let keyboardFocusIndex = $state<number | null>(null);
  const highlightedIndex = () => pointerIndex ?? keyboardFocusIndex;
  // 词条停驻期间累计反向偏移，用于抵消整体旋转。
  let offsets: { y: number; x: number }[] = [];

  const baseNodes = $derived(
    labels.map((label, i) => {
      const golden = Math.PI * (3 - Math.sqrt(5));
      // 采样点偏移半格，避免首尾两个词正好落在极点上（半径为 0，旋转时几乎不动）
      const y = 1 - ((i + 0.5) / labels.length) * 2;
      return {
        label,
        baseY: y * GLOBE_RADIUS,
        baseRadius: Math.sqrt(1 - y * y) * GLOBE_RADIUS,
        baseTheta: golden * i,
      };
    }),
  );

  // 退出动画期间组件尚未卸载，但派生值已暂停；只在渲染时投影节点。
  const nodes = $derived(project(step * ROTATION_SPEED_Y, STATIC_TILT + step * ROTATION_SPEED_X * 0.5));

  function project(rotY: number, rotX: number): CloudNode[] {
    return baseNodes.map((node, i) => {
      const offset = offsets[i] ?? { y: 0, x: 0 };
      const cy = Math.cos(rotY + offset.y);
      const sy = Math.sin(rotY + offset.y);
      const cx = Math.cos(rotX + offset.x);
      const sx = Math.sin(rotX + offset.x);
      const ox = Math.cos(node.baseTheta) * node.baseRadius;
      const oz = Math.sin(node.baseTheta) * node.baseRadius;
      const x1 = ox * cy - oz * sy;
      const z1 = oz * cy + ox * sy;
      const y2 = node.baseY * cx - z1 * sx;
      const z2 = z1 * cx + node.baseY * sx;
      const depth = Math.max(0, Math.min(1, (z2 + GLOBE_RADIUS) / (2 * GLOBE_RADIUS)));
      return {
        ...node,
        x: x1,
        y: y2,
        scale: PERSPECTIVE / (PERSPECTIVE - z2),
        // 背面的词更淡，形成纵深
        opacity: 0.25 + depth * 0.75,
        zIndex: Math.floor(z2),
      };
    });
  }

  onMount(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const loop = () => {
      const index = highlightedIndex();
      if (index !== null) {
        const offset = (offsets[index] ??= { y: 0, x: 0 });
        offset.y -= ROTATION_SPEED_Y;
        offset.x -= ROTATION_SPEED_X * 0.5;
      }
      step++;
      frame = requestAnimationFrame(loop);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      if (!reducedMotion.matches) loop();
    };
    sync();
    reducedMotion.addEventListener('change', sync);
    return () => {
      cancelAnimationFrame(frame);
      reducedMotion.removeEventListener('change', sync);
    };
  });
</script>

{#snippet chipContent(label: string, hovered: boolean)}
  <!-- 悬停光晕 -->
  <span
    class="cloud-glow pointer-events-none absolute inset-0 rounded-full shadow-2xl shadow-current/50 {hovered
      ? 'opacity-100'
      : 'opacity-0'}"
  ></span>
  <span class="relative">{label}</span>
{/snippet}

<div
  class="relative isolate flex h-0 w-0 items-center justify-center"
  aria-hidden={onSelect ? undefined : 'true'}
>
  {#each nodes as node, index (node.label)}
    {@const hovered = highlightedIndex() === index}
    {@const pointerFeedback = {
      onpointerenter: () => (pointerIndex = index),
      onpointerleave: () => {
        if (pointerIndex === index) pointerIndex = null;
      },
    }}
    {@const chipClass = `cloud-chip relative block rounded-full border bg-surface-raised px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shadow-[0_4px_16px_rgba(15,23,42,0.06)] backdrop-blur-xl select-none sm:text-sm dark:shadow-none ${toneClass(index)} ${
      hovered
        ? '-translate-y-1 scale-110 border-current/30 dark:border-current/60'
        : 'border-transparent'
    }`}
    {@const chipStyle = `opacity: ${hovered ? 0.95 : node.opacity};`}
    <div
      class="absolute will-change-transform"
      style="transform: translate3d({node.x}px, {node.y}px, 0) scale({node.scale}); z-index: {hovered
        ? 10000
        : node.zIndex};"
    >
      {#if onSelect}
        <button
          type="button"
          class="{chipClass} cursor-pointer"
          style={chipStyle}
          onclick={() => onSelect(index)}
          {...pointerFeedback}
          onfocus={(event) => {
            // 触摸点击也可能让按钮获得焦点，不能因此让词条在松手后仍停驻。
            if (event.currentTarget.matches(':focus-visible')) keyboardFocusIndex = index;
          }}
          onblur={() => (keyboardFocusIndex = null)}
        >
          {@render chipContent(node.label, hovered)}
        </button>
      {:else}
        <span class={chipClass} style={chipStyle} role="presentation" {...pointerFeedback}>
          {@render chipContent(node.label, hovered)}
        </span>
      {/if}
    </div>
  {/each}
</div>

<style>
  .cloud-chip {
    transition: all 1000ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  .cloud-glow {
    transition: opacity 1000ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  @media (prefers-reduced-motion: reduce) {
    .cloud-chip,
    .cloud-glow {
      transition-duration: 1ms;
    }
  }
</style>

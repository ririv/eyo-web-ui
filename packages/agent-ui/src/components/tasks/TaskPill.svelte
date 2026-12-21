<script lang="ts">
  import type { Snippet } from 'svelte';
  import { scale, slide } from 'svelte/transition';
  import { cubicInOut, cubicOut } from 'svelte/easing';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import { longPress, createLongPressClickGuard, type TaskPillPaint } from '@ririv/shared-kit';
  import TaskPillWidth from './TaskPillWidth.svelte';
  import {
    TASK_PILL_ACTIVE_CLASS,
    TASK_PILL_BADGE_CLASS,
    TASK_PILL_BASE_CLASS,
    TASK_PILL_DECORATED_ACTIVE_CLASS,
    TASK_PILL_DECORATED_BADGE_CLASS,
    TASK_PILL_DECORATED_IDLE_CLASS,
    TASK_PILL_IDLE_CLASS,
    TASK_PILL_LABEL_CLASS,
  } from '../../styles/taskPill.js';

  let {
    icon,
    expandedIcon,
    label,
    badge,
    paint,
    expansion = 'closed',
    title,
    onclick,
    onpointerenter,
    onpointerleave,
    onlongpress,
    onlongpressend,
  }: {
    icon?: Snippet;
    expandedIcon?: Snippet;
    label?: string;
    badge?: string;
    paint?: TaskPillPaint;
    expansion?: 'closed' | 'preview' | 'pinned';
    title: string;
    onclick: () => void;
    onpointerenter?: (event: PointerEvent) => void;
    onpointerleave?: (event: PointerEvent) => void;
    /** 触摸长按只请求按住期间的预览，不复用短按打开面板的行为。 */
    onlongpress?: () => void;
    onlongpressend?: () => void;
  } = $props();

  const clickGuard = createLongPressClickGuard();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const transitionDuration = $derived(reducedMotion.matches ? 0 : 180);
  const widthSlide = $derived({ axis: 'x' as const, duration: transitionDuration, easing: cubicOut });
  const iconSwap = $derived({ duration: transitionDuration, start: 0.8, easing: cubicInOut });
  const expanded = $derived(expansion === 'pinned');
  const appearanceClass = $derived.by(() => {
    if (paint) return expanded ? TASK_PILL_DECORATED_ACTIVE_CLASS : TASK_PILL_DECORATED_IDLE_CLASS;
    return `text-text-secondary ${expanded ? TASK_PILL_ACTIVE_CLASS : TASK_PILL_IDLE_CLASS}`;
  });
</script>

<button
  type="button"
  {title}
  onclick={(event) => {
    if (clickGuard.shouldSuppress() && event.detail !== 0) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onclick();
  }}
  onpointerdown={() => {
    // 新的手势不应被上一次长按留下的点击标记拦截。
    clickGuard.shouldSuppress();
  }}
  use:longPress={{
    enabled: onlongpress !== undefined,
    contextMenu: 'keyboard-only',
    onLongPress: (detail) => {
      // 键盘菜单键没有松手结束的触摸手势，沿用短按打开面板的入口。
      if (detail.source === 'contextmenu') {
        onclick();
        return;
      }
      clickGuard.arm();
      onlongpress?.();
    },
    onLongPressEnd: onlongpressend,
  }}
  class:long-press-scale={onlongpress !== undefined}
  {onpointerenter}
  {onpointerleave}
  aria-expanded={expansion !== 'closed'}
  style:--task-pill-ink={paint?.foreground}
  style:--task-pill-fill={paint?.fill}
  style:--task-pill-active-fill={paint?.activeFill}
  style:--task-pill-badge={paint?.badgeFill}
  class={`${TASK_PILL_BASE_CLASS} ${appearanceClass}`}
>
  <span class="flex shrink-0 items-center">
    {#if expandedIcon}
      <!-- 两个图标共用固定槽位，交接时不会挤动徽标。 -->
      <span class="relative size-4 shrink-0" aria-hidden="true">
        {#if expansion !== 'closed'}
          <span class="absolute inset-0 flex items-center justify-center" transition:scale={iconSwap}>
            {@render expandedIcon()}
          </span>
        {:else}
          <span class="absolute inset-0 flex items-center justify-center" transition:scale={iconSwap}>
            {@render icon?.()}
          </span>
        {/if}
      </span>
    {:else}
      {@render icon?.()}
    {/if}

    {#if badge}
      <span class="block shrink-0" class:ps-1.5={icon !== undefined} transition:slide={widthSlide}>
        <TaskPillWidth
          duration={transitionDuration}
          class="rounded-full {paint?.badgeFill
            ? TASK_PILL_DECORATED_BADGE_CLASS
            : TASK_PILL_BADGE_CLASS}"
        >
          <span class="block px-1.5 py-0.5 text-[10px] leading-none font-bold tabular-nums">
            {badge}
          </span>
        </TaskPillWidth>
      </span>
    {/if}
  </span>

  {#if label}
    <!-- 间距一起揭开；文本按完整宽度排版，省略号不会在过渡中来回跳。 -->
    <span class="block shrink-0 overflow-hidden ps-1.5" transition:slide={widthSlide}>
      <TaskPillWidth duration={transitionDuration}>
        <span class="block w-max {TASK_PILL_LABEL_CLASS}">{label}</span>
      </TaskPillWidth>
    </span>
  {/if}
</button>

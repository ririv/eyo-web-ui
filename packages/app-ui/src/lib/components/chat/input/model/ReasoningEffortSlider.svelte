<script lang="ts">
  import type { ReasoningEffort } from '@ririv/codex-api-adapter';
  import { Badge, NEUTRAL_PILL_BADGE_CLASS } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import {
    describeReasoningEffort,
    reasoningEffortLabel,
    isDefaultReasoningEffort,
  } from './reasoningEffort';
  import ReasoningEffortIcon from './ReasoningEffortIcon.svelte';

  let {
    options,
    value,
    defaultEffort = null,
    interaction = 'ready',
    presentation = 'full',
    inset = 'px-2',
    onCommit,
  }: {
    options: ReasoningEffort[];
    value: ReasoningEffort | null;
    defaultEffort?: ReasoningEffort | null;
    interaction?: 'ready' | 'saving' | 'disabled';
    presentation?: 'full' | 'inline';
    /** 与菜单分组标题对齐的左右内边距。 */
    inset?: string;
    /** 回调负责显示提交错误；完成前保留松手位置，不回跳到旧确认值。 */
    onCommit: (effort: ReasoningEffort) => void | Promise<void>;
  } = $props();

  /** 拖动中的档位；松手前只更新显示，避免每一档都写一次配置。 */
  let draftIndex = $state<number | null>(null);

  let committedIndex = $derived(value === null ? -1 : options.indexOf(value));
  let currentIndex = $derived(draftIndex ?? committedIndex);
  let displayEffort = $derived(currentIndex < 0 ? null : options[currentIndex]);
  let currentLabel = $derived(describeReasoningEffort(displayEffort, defaultEffort));
  let lastIndex = $derived(Math.max(1, options.length - 1));

  function toPercent(index: number) {
    return (index / lastIndex) * 100;
  }

  function readIndex(event: Event) {
    return Number((event.currentTarget as HTMLInputElement).value);
  }

  async function commitIndex(index: number) {
    const effort = options[index];
    if (!effort || index === committedIndex) {
      draftIndex = null;
      return;
    }
    draftIndex = index;
    try {
      await onCommit(effort);
    } finally {
      // 父组件在回调完成前更新确认值；失败则保留原确认值，此时才撤销草稿。
      draftIndex = null;
    }
  }

  function handleInput(event: Event) {
    draftIndex = readIndex(event);
  }

  async function handleChange(event: Event) {
    await commitIndex(readIndex(event));
  }

  // 未指定时原生 range 默认停在 0；用户直接点第一档不会触发 change，这里补上点击提交。
  async function handleUnsetClick(event: MouseEvent) {
    if (committedIndex >= 0 || interaction !== 'ready') return;
    const index = readIndex(event);
    if (index === 0 && draftIndex === null) {
      await commitIndex(0);
    }
  }
</script>

{#snippet defaultBadge()}
  {#if defaultEffort !== null}
    <!-- 保留徽标尺寸，切档时不挪动右侧仪表。 -->
    <Badge
      aria-hidden={true}
      class={[
        NEUTRAL_PILL_BADGE_CLASS,
        { invisible: !isDefaultReasoningEffort(displayEffort, defaultEffort) },
      ]}>{m.model_selector_default()}</Badge
    >
  {/if}
{/snippet}

<div class="{inset} {presentation === 'inline' ? 'py-1' : 'pt-1 pb-2'}">
  {#if presentation === 'inline'}
    <div class="flex items-center justify-between gap-2 text-xs font-medium">
      <span class="shrink-0 text-text-tertiary">{m.model_selector_reasoning_short()}</span>
      <span class="flex min-w-0 items-center justify-end gap-1.5 text-end text-text-secondary" aria-hidden="true">
        {@render defaultBadge()}
        <span data-current-effort>
          {displayEffort === null ? m.model_selector_reasoning_unset() : reasoningEffortLabel(displayEffort)}
        </span>
      </span>
    </div>
  {:else}
    <div class="flex items-center justify-between gap-4 py-1 text-xs text-text-muted">
      <span class="font-medium text-text-tertiary">
        {m.model_selector_reasoning()}
      </span>
      <span class="flex shrink-0 items-center gap-1.5">
        {@render defaultBadge()}
        <span role="img" aria-label={currentLabel}>
          <ReasoningEffortIcon effort={displayEffort} {options} size={16} />
        </span>
      </span>
    </div>
  {/if}

  <div class="relative mx-2 {presentation === 'full' ? 'mt-2' : 'mt-1'} {interaction === 'disabled' ? 'opacity-50' : ''}">
    <div
      class="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-text-muted/25"
    >
      {#if currentIndex >= 0}
        <div
          class="h-full rounded-full bg-text-secondary transition-[width] duration-[var(--motion-fast)]"
          style={`width: ${toPercent(currentIndex)}%;`}
        ></div>
      {/if}
    </div>

    {#each options as option, index (option)}
      <span
        data-effort-tick={option}
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full {index === currentIndex
          ? 'bg-transparent'
          : index < currentIndex
            ? 'bg-white'
            : 'bg-text-muted/50'}"
        style={`left: ${toPercent(index)}%;`}
      ></span>
    {/each}

    <input
      type="range"
      min="0"
      max={options.length - 1}
      step="1"
      value={currentIndex < 0 ? 0 : currentIndex}
      disabled={interaction !== 'ready'}
      aria-busy={interaction === 'saving'}
      oninput={handleInput}
      onchange={handleChange}
      onclick={handleUnsetClick}
      class="reasoning-effort-slider peer"
      aria-label={m.model_selector_reasoning()}
      aria-valuetext={currentLabel}
    />

    {#if currentIndex >= 0}
      <div
        class="pointer-events-none absolute top-1/2 z-20 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slider-thumb shadow-app-control ring-1 ring-border-subtle transition-[left] duration-[var(--motion-fast)] peer-focus-visible:ring-2 peer-focus-visible:ring-focus-ring"
        style={`left: ${toPercent(currentIndex)}%;`}
      ></div>
    {/if}
  </div>

  {#if presentation === 'full'}
    <div class="relative mx-2 mt-1.5 text-[11px] leading-4 text-text-muted">
      <!-- 档位文字按刻度绝对定位，不参与宽度计算；这一行不可见的等宽列负责撑开弹层，保证相邻文字不重叠。 -->
      <div
        data-effort-label-sizer
        aria-hidden="true"
        class="invisible grid h-4 gap-x-2 font-medium whitespace-nowrap"
        style={`grid-template-columns: repeat(${options.length}, minmax(max-content, 1fr));`}
      >
        {#each options as option (option)}
          <span>{reasoningEffortLabel(option)}</span>
        {/each}
      </div>
      {#each options as option, index (option)}
        <!-- 首尾文字贴齐轨道两端，避免以端点居中时溢出被裁剪。 -->
        <span
          class="absolute top-0 whitespace-nowrap {index === 0
            ? ''
            : index === options.length - 1
              ? '-translate-x-full'
              : '-translate-x-1/2'} {index === currentIndex ? 'font-medium text-text-primary' : ''}"
          style={`left: ${toPercent(index)}%;`}
        >
          {reasoningEffortLabel(option)}
        </span>
      {/each}
    </div>
  {/if}
</div>

<style>
  /* 原生 range 只保留命中区域与键盘交互，视觉交给自绘轨道与滑块。 */
  .reasoning-effort-slider {
    -webkit-appearance: none;
    appearance: none;
    display: block;
    position: relative;
    z-index: 10;
    /* 原生滑块的可移动范围会减去滑块宽度，向两侧各外扩半个滑块，让档位与自绘轨道的 0%~100% 对齐。 */
    width: calc(100% + 24px);
    height: 24px;
    margin: 0 -12px;
    cursor: pointer;
    background: transparent;
    opacity: 0;
  }

  .reasoning-effort-slider:disabled {
    cursor: default;
  }

  .reasoning-effort-slider::-webkit-slider-runnable-track {
    height: 4px;
    background: transparent;
  }

  .reasoning-effort-slider::-webkit-slider-thumb {
    -webkit-appearance: none;
    height: 24px;
    width: 24px;
    margin-top: -10px;
    background: transparent;
  }
</style>

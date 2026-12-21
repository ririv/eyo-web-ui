<script lang="ts">
  import type { Component } from 'svelte';
  import { SlidingSelectionIndicator } from '@ririv/shared-kit-svelte';

  type SegmentedIcon = Component<{ size?: number | string; class?: string; strokeWidth?: number }>;

  export interface SegmentedOption {
    id: string;
    label: string;
    /** 可选的前置图标，用于让选项一眼可辨，纯文字选项可不给。 */
    icon?: SegmentedIcon;
  }

  let {
    id,
    options,
    value,
    onSelect,
    /** 分组标题已经充当标签时传入它；否则默认关联 SettingsField 的 group 标签。 */
    ariaLabel,
  }: {
    id: string;
    options: SegmentedOption[];
    value: string;
    onSelect: (id: string) => void;
    ariaLabel?: string;
  } = $props();

  const selectedIndex = $derived(options.findIndex((option) => option.id === value));
</script>

<!--
  少量互斥选项用分段控件表达，比整组列表行更紧凑。
  外层不再形成卡片，只有当前选项使用轻背景表达选择状态。
-->
<div
  {id}
  role="radiogroup"
  aria-label={ariaLabel}
  aria-labelledby={ariaLabel ? undefined : `${id}-label`}
  class="relative isolate flex gap-(--settings-segment-gap) [--settings-segment-gap:var(--spacing)]"
>
  {#if selectedIndex >= 0}
    <!-- 位移百分比相对于滑块自身宽度，还需加上前面各段的间隔。 -->
    <SlidingSelectionIndicator
      class="rounded-[calc(var(--radius-control)-2px)]"
      width={`calc((100% - ${options.length - 1} * var(--settings-segment-gap)) / ${options.length})`}
      offset={`calc(${selectedIndex * 100}% + ${selectedIndex} * var(--settings-segment-gap))`}
    />
  {/if}
  {#each options as option (option.id)}
    {@const Icon = option.icon}
    {@const selected = value === option.id}
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      class={[
        'relative z-[1] flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-3 py-1.5 text-[13px] font-medium transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none',
        selected
          ? 'text-text-primary'
          : 'text-text-secondary hover:bg-surface-hover',
      ]}
      onclick={() => onSelect(option.id)}
    >
      {#if Icon}
        <Icon size={15} strokeWidth={2} />
      {/if}
      <span class="truncate">{option.label}</span>
    </button>
  {/each}
</div>

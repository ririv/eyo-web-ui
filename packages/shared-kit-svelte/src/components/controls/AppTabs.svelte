<script lang="ts" generics="TValue extends string">
  import type { AppTabOption } from './appTabs';
  import { untrack, type Snippet } from 'svelte';
  import SlidingSelectionIndicator from './SlidingSelectionIndicator.svelte';
  import { overflowFade } from '../../lib/overflowFade.js';

  let {
    id,
    value,
    options,
    onChange,
    children,
    trailing,
    ariaLabel,
    tabClass = '',
    inactiveTextClass = 'text-text-muted',
    indicatorClass = '',
    class: className = '',
  }: {
    id?: string;
    value: TValue;
    options: AppTabOption<TValue>[];
    onChange: (value: TValue) => void;
    children?: Snippet<[AppTabOption<TValue>, boolean]>;
    trailing?: Snippet<[AppTabOption<TValue>, boolean]>;
    ariaLabel?: string;
    /** 标签外观和滑块外观可分别组合。 */
    tabClass?: string;
    inactiveTextClass?: string;
    indicatorClass?: string;
    class?: string;
  } = $props();

  const tabBaseClass =
    'relative z-[1] flex shrink-0 items-center whitespace-nowrap transition-colors duration-[var(--motion-fast)] motion-reduce:transition-none';

  let track = $state<HTMLDivElement>();
  let indicator = $state<{ left: number; width: number } | null>(null);

  function measureSelection() {
    const selected = track?.querySelector<HTMLButtonElement>('button[aria-selected="true"]');
    if (!selected?.offsetWidth) {
      indicator = null;
      return;
    }
    const { offsetLeft: left, offsetWidth: width } = selected;
    if (indicator?.left !== left || indicator.width !== width) indicator = { left, width };
  }

  // 标签与计数可以改变按钮宽度；在本地布局坐标中测量，横向滚动不改变指标位置。
  $effect(() => {
    void value;
    void options;
    void track;
    // 首次挂载用 ResizeObserver 在浏览器完成布局后定位滑块，避免在整页转场开场同步测量。
    if (typeof ResizeObserver !== 'undefined' && untrack(() => indicator) === null) return;
    untrack(measureSelection);
  });

  $effect(() => {
    void options;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measureSelection);
    observer.observe(track);
    for (const button of track.querySelectorAll('button')) observer.observe(button);
    return () => observer.disconnect();
  });
</script>

{#snippet tabButtons()}
  {#each options as option (option.value)}
    {@const selected = value === option.value}
    {#if option.separatorBefore}
      <span aria-hidden="true" class="mx-1 h-4 w-px shrink-0 bg-border-subtle"></span>
    {/if}
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onclick={() => onChange(option.value)}
      class={[
        tabBaseClass,
        tabClass,
        selected
          ? 'text-text-primary'
          : `${inactiveTextClass} hover:bg-surface-hover`,
      ]}
    >
      {#if children}
        {@render children(option, selected)}
      {/if}
      <span>{option.label}</span>
      {#if trailing}
        {@render trailing(option, selected)}
      {/if}
    </button>
  {/each}
{/snippet}

<div
  {id}
  use:overflowFade={{ content: track }}
  class="overflow-x-auto {className}"
  role="tablist"
  aria-label={ariaLabel}
>
  <div class="relative isolate flex w-max items-center gap-1" bind:this={track}>
    {#if indicator}
      <SlidingSelectionIndicator
        class={indicatorClass}
        width="{indicator.width}px"
        offset="{indicator.left}px"
      />
    {/if}
    {@render tabButtons()}
  </div>
</div>

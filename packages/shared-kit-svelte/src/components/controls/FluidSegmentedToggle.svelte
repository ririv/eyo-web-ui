<script lang="ts">
  import type { Component } from 'svelte';

  interface Option {
    id: string;
    label: string;
    icon?: Component;
  }

  let {
    options = [],
    value = $bindable(),
    activeColor = 'text-accent',
    inactiveColor = 'text-text-tertiary hover:text-text-secondary',
    class: className = '',
    itemWidth = 64,
  } = $props<{
    options: Option[];
    value: string;
    activeColor?: string;
    inactiveColor?: string;
    class?: string;
    itemWidth?: number;
  }>();

  let activeIndex = $derived(options.findIndex((o: Option) => o.id === value));
</script>

<div
  class="relative flex h-9 items-center overflow-hidden rounded-full bg-surface-inset p-1 {className}"
>
  <!-- Sliding Background Indicator -->
  <div
    class="absolute h-7 rounded-full bg-control-indicator shadow-sm transition-all duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
    style="
      width: {itemWidth}px;
      left: {activeIndex * (itemWidth + 8) + 4}px;
    "
  ></div>

  {#each options as option (option.id)}
    <button
      type="button"
      class="relative z-10 flex h-7 items-center justify-center gap-1.5 px-2 py-1 text-[12px] font-bold transition-colors duration-300
        {value === option.id ? activeColor : inactiveColor}"
      style="width: {itemWidth}px;"
      onclick={() => (value = option.id)}
    >
      {#if option.icon}
        {@const Icon = option.icon}
        <Icon size={13} strokeWidth={2.5} />
      {/if}
      <span>{option.label}</span>
    </button>
  {/each}
</div>

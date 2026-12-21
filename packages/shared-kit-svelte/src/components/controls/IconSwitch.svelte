<script lang="ts" generics="T">
  import { fade } from 'svelte/transition';

  interface Option<T> {
    value: T;
    icon: string;
    label: string;
    title?: string;
  }

  interface Props<T> {
    value: T;
    options: Option<T>[];
    class?: string;
    highlightValue?: T | null;
  }

  let {
    value = $bindable(),
    options,
    class: className = '',
    highlightValue = null,
  }: Props<T> = $props();

  let selectedOption = $derived(options.find((o) => o.value === value) || options[0]);
  let selectedIndex = $derived(options.findIndex((o) => o.value === value));
</script>

<div class={`inline-flex items-center gap-3 ${className}`}>
  <!-- Capsule Switch -->
  <div
    class="relative flex cursor-pointer gap-2 rounded-full border border-border-subtle bg-surface-selected p-0.5 select-none"
    onclick={() => (value = options[(selectedIndex + 1) % options.length].value)}
    onkeydown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        value = options[(selectedIndex + 1) % options.length].value;
      }
    }}
    role="button"
    tabindex="0"
  >
    <!-- Sliding Indicator -->
    <div
      class="pointer-events-none absolute top-0.5 bottom-0.5 rounded-full bg-control-indicator shadow-sm ring-1 ring-border-subtle transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]"
      style="left: 2px; width: 24px; transform: translateX({selectedIndex * 32}px);"
    ></div>

    {#each options as option (option.value)}
      <button
        class="relative z-10 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors duration-200 outline-none"
        title={option.title || option.label}
        type="button"
      >
        <img
          src={option.icon}
          alt=""
          class="h-3.5 w-3.5 transition-all duration-200 {value === option.value
            ? 'scale-110 opacity-100'
            : 'opacity-50 grayscale hover:opacity-75'}"
          draggable="false"
        />

        <!-- Highlight Mask -->
        {#if highlightValue === option.value}
          <div
            transition:fade={{ duration: 300 }}
            class="pointer-events-none absolute inset-0 z-20 rounded-full bg-danger/40"
          ></div>
        {/if}
      </button>
    {/each}
  </div>

  <!-- Label on the right -->
  {#key selectedOption.value}
    <span class="min-w-[60px] text-xs font-medium text-text-secondary transition-all">
      {selectedOption.label}
    </span>
  {/key}
</div>

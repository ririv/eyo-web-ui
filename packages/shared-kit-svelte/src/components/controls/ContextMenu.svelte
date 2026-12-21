<script lang="ts">
  import { onMount, onDestroy, type Snippet } from 'svelte';
  import { POPOVER_GLASS_SURFACE_CLASS } from '@ririv/shared-kit';

  export interface MenuItem {
    label: string;
    onClick: () => void;
    icon?: Snippet;
    variant?: 'danger' | 'default';
  }

  interface Props {
    x: number;
    y: number;
    items: MenuItem[];
    onClose: () => void;
  }

  let { x, y, items, onClose }: Props = $props();

  let menuEl: HTMLDivElement | undefined = $state();
  const hasAnyIcon = $derived(items.some((i) => i.icon));

  function handleClickOutside(e: MouseEvent) {
    if (menuEl && !menuEl.contains(e.target as Node)) {
      onClose();
    }
  }

  onMount(() => {
    // 使用捕获阶段，避免外部点击先触发其它交互。
    document.addEventListener('mousedown', handleClickOutside, true);
    document.addEventListener('contextmenu', handleClickOutside, true);
  });

  onDestroy(() => {
    document.removeEventListener('mousedown', handleClickOutside, true);
    document.removeEventListener('contextmenu', handleClickOutside, true);
  });

  // 保持菜单在可视区域内。
  let adjustedX = $state(0);
  let adjustedY = $state(0);

  $effect(() => {
    if (menuEl) {
      const rect = menuEl.getBoundingClientRect();
      const padding = 10;

      if (x + rect.width > window.innerWidth) {
        adjustedX = window.innerWidth - rect.width - padding;
      } else {
        adjustedX = x;
      }

      if (y + rect.height > window.innerHeight) {
        adjustedY = window.innerHeight - rect.height - padding;
      } else {
        adjustedY = y;
      }
    }
  });
</script>

<div
  bind:this={menuEl}
  class="fixed z-[1000] min-w-[100px] rounded-menu p-[var(--menu-inset)] {POPOVER_GLASS_SURFACE_CLASS} animate-in fade-in zoom-in duration-100"
  style="top: {adjustedY}px; left: {adjustedX}px;"
  role="menu"
  tabindex="-1"
>
  {#each items as item (item.label)}
    <button
      class="flex w-full cursor-pointer items-center gap-2 rounded-menu-item border-none bg-transparent px-3 py-1.5 text-left text-sm transition-colors
                   {item.variant === 'danger'
        ? 'text-danger hover:bg-danger/10'
        : 'text-text-secondary hover:bg-surface-hover'}"
      onclick={() => {
        item.onClick();
        onClose();
      }}
      role="menuitem"
    >
      {#if hasAnyIcon}
        <span class="flex w-4 flex-shrink-0 items-center justify-center opacity-70">
          {#if item.icon}
            {@render item.icon()}
          {/if}
        </span>
      {/if}
      <span class="flex-1">{item.label}</span>
    </button>
  {/each}
</div>

<style>
  /* 菜单容器本身不显示焦点描边。 */
  div:focus {
    outline: none;
  }
</style>

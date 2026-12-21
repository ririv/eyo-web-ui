<script lang="ts" generics="TTab extends DockTab">
  import { ChevronLeft, Plus, X } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import type { DockTab } from './types';

  let {
    tabs,
    activeTabId,
    onBack,
    onActivate,
    onClose,
    onAdd,
    closeLabel,
    addLabel,
    backLabel,
    tabContent,
    class: className = '',
  }: {
    tabs: readonly TTab[];
    activeTabId: string;
    onBack?: () => void;
    onActivate: (tab: TTab) => void;
    onClose?: (tab: TTab) => void;
    /** 参数是触发按钮，便于调用方在它旁边弹出选择菜单。 */
    onAdd?: (trigger: HTMLElement) => void;
    closeLabel: (tab: TTab) => string;
    addLabel?: string;
    backLabel?: string;
    tabContent?: Snippet<[TTab, boolean]>;
    class?: string;
  } = $props();
</script>

<div
  class="flex h-10 min-w-0 shrink-0 items-stretch border-b border-border-primary bg-bg-secondary any-pointer-coarse:h-11 {className}"
>
  {#if onBack && backLabel}
    <div class="flex shrink-0 items-center px-1">
      <button
        type="button"
        data-initial-focus
        class="flex h-8 w-8 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary any-pointer-coarse:size-11"
        title={backLabel}
        aria-label={backLabel}
        onclick={onBack}
      >
        <ChevronLeft size={18} />
      </button>
    </div>
  {/if}

  <div class="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto px-1" role="tablist">
    {#each tabs as tab (tab.id)}
      {@const selected = tab.id === activeTabId}
      <div
        class="relative flex h-8 max-w-48 min-w-28 shrink-0 items-center rounded-md {selected
          ? 'bg-surface-selected text-text-primary'
          : 'text-text-tertiary hover:bg-surface-hover hover:text-text-primary'}"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selected}
          class="flex h-full min-w-0 flex-1 items-center gap-1.5 px-3 text-left text-xs font-medium outline-none"
          onclick={() => onActivate(tab)}
        >
          {#if tabContent}
            {@render tabContent(tab, selected)}
          {:else}
            <span class="truncate">{tab.title}</span>
          {/if}
        </button>

        {#if tab.closable && onClose}
          <button
            type="button"
            class="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 hover:bg-surface-hover hover:text-text-primary"
            title={closeLabel(tab)}
            aria-label={closeLabel(tab)}
            onclick={() => onClose?.(tab)}
          >
            <X size={14} />
          </button>
        {/if}
      </div>
    {/each}
  </div>

  {#if onAdd && addLabel}
    <div class="flex shrink-0 items-center px-1">
      <button
        type="button"
        class="flex h-8 w-8 items-center justify-center rounded-md text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary any-pointer-coarse:size-11"
        title={addLabel}
        aria-label={addLabel}
        onclick={(event) => onAdd?.(event.currentTarget)}
      >
        <Plus size={16} />
      </button>
    </div>
  {/if}
</div>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ActionMenu, AppListRow, useMediaQuery } from '@ririv/shared-kit-svelte';
  import type { ActionMenuItem } from '@ririv/shared-kit-svelte';
  import BottomSheet from './BottomSheet.svelte';
  import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';
  import type { AdaptivePopoverPresentation } from './AdaptivePopover.svelte';

  let {
    open,
    items,
    label,
    triggerElement,
    onClose,
    itemLeading,
    presentation = 'adaptive',
    side = 'bottom',
    align = 'end',
    matchTriggerWidth = false,
  }: {
    open: boolean;
    items: ActionMenuItem[];
    /** 抽屉的无障碍名称。 */
    label: string;
    triggerElement: HTMLElement | undefined;
    onClose: () => void;
    itemLeading?: Snippet<[ActionMenuItem]>;
    presentation?: AdaptivePopoverPresentation;
    side?: 'top' | 'bottom';
    align?: 'start' | 'center' | 'end';
    /** 桌面菜单宽度与触发元素一致；抽屉形态不受影响。 */
    matchTriggerWidth?: boolean;
  } = $props();

  const isWideViewport = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);

  const asSheet = $derived(
    presentation === 'sheet' || (presentation === 'adaptive' && !isWideViewport.matches),
  );

  function select(item: ActionMenuItem) {
    if (item.disabled) return;
    item.onSelect();
    onClose();
  }
</script>

{#if asSheet}
  <BottomSheet isOpen={open} {label} {onClose} panelClass="app-sheet-list">
    {#each items as item (item.id)}
      {#snippet itemIcon()}
        {#if itemLeading}
          {@render itemLeading(item)}
        {:else if item.icon}
          <item.icon size={18} />
        {/if}
      {/snippet}
      <AppListRow
        class="app-list-row"
        tone={item.tone ?? 'default'}
        disabled={item.disabled}
        leading={itemLeading || item.icon ? itemIcon : undefined}
        leadingColor="inherit"
        trailing={item.meta}
        onclick={() => select(item)}
      >
        <span>{item.label}</span>
      </AppListRow>
    {/each}
  </BottomSheet>
{:else}
  <ActionMenu
    {open}
    {items}
    {side}
    {align}
    {matchTriggerWidth}
    {itemLeading}
    {triggerElement}
    exclude={[triggerElement]}
    {onClose}
  />
{/if}

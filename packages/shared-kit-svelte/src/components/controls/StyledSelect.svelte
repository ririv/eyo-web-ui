<script lang="ts">
  import { Check, ChevronDown } from '@lucide/svelte';
  import ActionMenu from './ActionMenu.svelte';
  import type { ActionMenuItem } from './ActionMenuItem';
  import type { StyledSelectMenu, StyledSelectOption } from './StyledSelectTypes';

  let {
    id,
    value,
    options,
    disabled = false,
    placeholder = '',
    ariaDescribedby,
    triggerClass = 'min-h-10 rounded-control border border-border-subtle bg-surface-input px-3 py-2.5 text-sm text-input-text outline-none focus-visible:border-border-strong focus-visible:ring-1 focus-visible:ring-accent/50',
    onSelect,
    menu,
  }: {
    id?: string;
    value: string | undefined;
    options: StyledSelectOption[];
    disabled?: boolean;
    placeholder?: string;
    ariaDescribedby?: string;
    /** 触发框的字段外观由表单提供，选择行为和菜单样式仍由组件统一。 */
    triggerClass?: string;
    onSelect: (value: string) => void;
    menu?: StyledSelectMenu;
  } = $props();

  let open = $state(false);
  let trigger = $state<HTMLButtonElement>();
  const menuId = $props.id();

  const selected = $derived(options.find((option) => option.id === value));
  // 选择可能需要确认；只有调用方更新 value 后才显示新值，这里不保存本地选中态。
  const items = $derived<ActionMenuItem[]>(
    options.map((option) => ({
      id: option.id,
      label: option.label,
      checked: option.id === value,
      meta: option.id === value ? selectedMark : undefined,
      onSelect: () => onSelect(option.id),
    })),
  );

  function close() {
    open = false;
  }
</script>

{#snippet selectedMark()}
  <Check size={15} class="text-text-secondary" />
{/snippet}

<button
  {id}
  bind:this={trigger}
  type="button"
  {disabled}
  aria-haspopup="menu"
  aria-expanded={open}
  aria-controls={open && !menu ? menuId : undefined}
  aria-describedby={ariaDescribedby}
  onclick={() => (open = !open)}
  class="relative flex w-full items-center gap-2 text-left disabled:opacity-50 {triggerClass}"
>
  <span class="min-w-0 flex-1 truncate {selected ? '' : 'text-text-muted'}">
    {selected?.label ?? placeholder}
  </span>
  <ChevronDown
    size={16}
    class="pointer-events-none shrink-0 text-text-muted transition-transform motion-reduce:transition-none {open
      ? 'rotate-180'
      : ''}"
  />
</button>

{#if menu}
  {@render menu({ open, items, triggerElement: trigger, onClose: close })}
{:else}
  <ActionMenu
    id={menuId}
    {open}
    {items}
    side="auto"
    align="start"
    matchTriggerWidth
    focusOnOpen
    triggerElement={trigger}
    exclude={[trigger]}
    onClose={close}
  />
{/if}

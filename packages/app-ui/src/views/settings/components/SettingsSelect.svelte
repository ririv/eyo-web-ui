<script lang="ts">
  import { StyledSelect } from '@ririv/shared-kit-svelte';
  import type { StyledSelectMenuContext, StyledSelectOption } from '@ririv/shared-kit-svelte';
  import AdaptiveActionMenu from '$lib/components/ui/AdaptiveActionMenu.svelte';

  let {
    id,
    label,
    value,
    options,
    disabled = false,
    onSelect,
  }: {
    id: string;
    /** 菜单（移动端抽屉）的无障碍名称，通常与字段标签一致。 */
    label: string;
    value: string;
    options: StyledSelectOption[];
    disabled?: boolean;
    onSelect: (value: string) => void;
  } = $props();
</script>

<StyledSelect {id} {value} {options} {disabled} {onSelect}>
  {#snippet menu({ open, items, triggerElement, onClose }: StyledSelectMenuContext)}
    <AdaptiveActionMenu
      {open}
      {items}
      {label}
      align="start"
      matchTriggerWidth
      {triggerElement}
      {onClose}
    />
  {/snippet}
</StyledSelect>

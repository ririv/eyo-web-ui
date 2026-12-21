<script lang="ts">
  import { MoreHorizontal, RefreshCw, Settings2, Trash2 } from '@lucide/svelte';
  import { ActionMenu, IconButton, type ActionMenuItem } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';

  let {
    canEdit,
    canReload,
    onEdit,
    onRemove,
    onReload,
  }: {
    canEdit: boolean;
    canReload: boolean;
    onEdit: () => void;
    onRemove: () => void;
    onReload: () => void;
  } = $props();

  let open = $state(false);
  let triggerElement = $state<HTMLButtonElement>();
  let items = $derived<ActionMenuItem[]>([
    {
      id: 'edit',
      label: m.common_edit(),
      icon: Settings2,
      disabled: !canEdit,
      onSelect: onEdit,
    },
    {
      id: 'reload',
      label: m.plugins_reload_mcp_server(),
      icon: RefreshCw,
      disabled: !canReload,
      onSelect: onReload,
    },
    {
      id: 'remove',
      label: m.common_remove(),
      icon: Trash2,
      tone: 'danger',
      disabled: !canEdit,
      onSelect: onRemove,
    },
  ]);
</script>

<IconButton
  bind:element={triggerElement}
  size="md"
  title={m.common_more()}
  ariaExpanded={open}
  onclick={() => (open = !open)}
>
  <MoreHorizontal size={17} />
</IconButton>

<ActionMenu
  {open}
  {items}
  side="bottom"
  align="end"
  fitContentWidth
  exclude={[triggerElement]}
  {triggerElement}
  onClose={() => (open = false)}
/>

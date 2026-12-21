<script lang="ts">
  import { ActionMenu, type ActionMenuItem } from '@ririv/shared-kit-svelte';
  import type { RightPanelEntry } from '$lib/plugins/rightPanels';
  import PluginRenderer from '@ririv/app-plugin-runtime/src/svelte/PluginRenderer.svelte';

  let {
    open,
    panels,
    triggerElement,
    portalTarget,
    side = 'bottom',
    align = 'end',
    onSelect,
    onClose,
  }: {
    open: boolean;
    panels: readonly RightPanelEntry[];
    triggerElement: HTMLElement | undefined;
    portalTarget?: HTMLElement;
    side?: 'top' | 'bottom';
    align?: 'start' | 'center' | 'end';
    onSelect: (panelId: string) => void;
    onClose: () => void;
  } = $props();

  let iconById = $derived(new Map(panels.map((panel) => [panel.id, panel.icon])));
</script>

<ActionMenu
  {open}
  items={panels.map((panel) => ({
    id: panel.id,
    label: panel.title,
    onSelect: () => onSelect(panel.id),
  }))}
  {side}
  {align}
  exclude={[triggerElement]}
  {triggerElement}
  {portalTarget}
  {onClose}
  class="w-48"
>
  {#snippet itemLeading(item: ActionMenuItem)}
    {@const icon = iconById.get(item.id)}
    {#if icon}
      <PluginRenderer
        renderer={icon}
        renderProps={{ size: 15, className: 'shrink-0' }}
        tag="span"
        className="flex shrink-0 text-text-muted"
      />
    {/if}
  {/snippet}
</ActionMenu>

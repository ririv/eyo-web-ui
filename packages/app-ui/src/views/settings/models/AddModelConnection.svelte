<script lang="ts">
  import { Plus } from '@lucide/svelte';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import AdaptiveActionMenu from '$lib/components/ui/AdaptiveActionMenu.svelte';
  import ProviderIcon from '$lib/components/controls/ProviderIcon.svelte';
  import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';
  import { APP_SETTINGS_GROUP_ICON_ACTION_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';

  let {
    connections,
    onSelect,
  }: {
    connections: readonly { providerId: string; title: () => string }[];
    onSelect: (providerId: string) => void;
  } = $props();
  let open = $state(false);
  let trigger = $state<HTMLButtonElement>();
  const isWideViewport = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);
  const items = $derived(
    connections.map((connection) => ({
      id: connection.providerId,
      label: connection.title(),
      onSelect: () => onSelect(connection.providerId),
    })),
  );
</script>

<button
  bind:this={trigger}
  type="button"
  class={APP_SETTINGS_GROUP_ICON_ACTION_CLASS}
  aria-label={m.settings_models_add_connection()}
  title={m.settings_models_add_connection()}
  aria-haspopup={isWideViewport.matches ? 'menu' : 'dialog'}
  aria-expanded={open}
  onclick={() => (open = !open)}
>
  <Plus size={16} aria-hidden="true" />
</button>
<AdaptiveActionMenu
  {open}
  {items}
  label={m.settings_models_add_connection()}
  triggerElement={trigger}
  onClose={() => (open = false)}
>
  {#snippet itemLeading(item)}
    <ProviderIcon providerId={item.id} />
  {/snippet}
</AdaptiveActionMenu>

<script lang="ts">
  import FloatingSurface from './FloatingSurface.svelte';
  import { provideDismissLayerRegistry } from '@ririv/shared-kit-svelte';
  let { registry, onExpand }: { registry: Parameters<typeof provideDismissLayerRegistry>[0]; onExpand: () => void } = $props();
  let open = $state(false);
  let anchor = $state<HTMLButtonElement>();
  provideDismissLayerRegistry({ register: (layer) => registry.register(layer) });
</script>

<button type="button" bind:this={anchor} onclick={() => (open = true)}>Open</button>
{#if open && anchor}
  <FloatingSurface title="Preview" {anchor} {onExpand} onClose={() => (open = false)}>
    <textarea aria-label="Content"></textarea>
  </FloatingSurface>
{/if}

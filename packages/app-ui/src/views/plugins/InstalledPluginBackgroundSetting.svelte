<script lang="ts">
  import { APP_ACTION_CONTROL_MUTED_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import type { InstalledPluginPackages, InstalledPluginRow } from './installedPluginPackages.svelte';

  let { plugin, packages }: { plugin: InstalledPluginRow; packages: InstalledPluginPackages } = $props();
  const background = $derived(packages.background);
  const selected = $derived($background.type === 'image' && $background.id === plugin.id);
</script>

<section class="space-y-2">
  <h2 class="text-sm font-semibold text-text-primary">{m.plugins_extensions_backgrounds()}</h2>
  {#if !plugin.enabled}
    <p class="text-sm text-text-muted">{m.plugins_extensions_background_enable_first()}</p>
  {:else}
    <button
      type="button"
      class="touch-target disabled:opacity-50 {APP_ACTION_CONTROL_MUTED_CLASS}"
      disabled={packages.operation.type !== 'idle'}
      onclick={() => void packages.toggleBackground(plugin.id)}
    >
      {selected ? m.plugins_agent_packages_background_remove() : m.plugins_agent_packages_background_use()}
    </button>
  {/if}
</section>

<script lang="ts">
  import { Badge, NEUTRAL_PILL_BADGE_CLASS } from '@ririv/shared-kit-svelte';
  import type { PluginPackageCapability } from '$lib/plugins/pluginPackageCapabilities';
  import * as m from '$lib/paraglide/messages.js';
  let { capabilities }: { capabilities: readonly PluginPackageCapability[] } = $props();

  function label(capability: PluginPackageCapability) {
    switch (capability) {
      case 'skills': return m.plugins_tabs_skills();
      case 'mcp': return m.plugins_tabs_mcp();
      case 'hooks': return m.plugins_market_hooks();
      case 'extension': return m.plugins_package_capability_extension();
    }
  }
</script>

{#if capabilities.length > 0}
  <ul class="mt-1 flex flex-wrap gap-1">
    {#each capabilities as capability (capability)}
      <li class="flex">
        <Badge class={NEUTRAL_PILL_BADGE_CLASS}>
          {label(capability)}
        </Badge>
      </li>
    {/each}
  </ul>
{/if}

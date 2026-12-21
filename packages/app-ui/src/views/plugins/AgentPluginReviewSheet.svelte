<script lang="ts">
  import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
  import { APP_BLOCK_BUTTON_PRIMARY_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import PluginPackageCapabilityLabels from './PluginPackageCapabilityLabels.svelte';
  import { installedPackageCapabilities } from '$lib/plugins/pluginPackageCapabilities';
  import type { InstalledPluginPackages } from './installedPluginPackages.svelte';

  let { packages }: { packages: InstalledPluginPackages } = $props();
  const operation = $derived(packages.operation);
  const candidate = $derived('candidate' in operation ? operation.candidate : null);
</script>

<BottomSheet
  isOpen={operation.type === 'review' || operation.type === 'installing'}
  label={m.plugins_agent_packages_review()}
  onClose={packages.cancelReview}
  onAfterClose={packages.finishClose}
>
  {#if candidate}
    <div class="selectable-content mx-auto max-w-2xl space-y-3 px-3 py-2">
      <h3 class="font-semibold">{candidate.manifest.displayName}</h3>
      <PluginPackageCapabilityLabels capabilities={installedPackageCapabilities(candidate.features)} />
      {#if candidate.manifest.description}
        <p class="text-sm text-text-secondary">{candidate.manifest.description}</p>
      {/if}
      {#if candidate.features.hasBackground}
        <p class="text-sm text-text-secondary">{m.plugins_agent_packages_background_review()}</p>
      {/if}
      {#if candidate.features.hasHooks}
        <p class="text-sm text-text-secondary">{m.plugins_market_hooks_warning()}</p>
      {/if}
      {#if candidate.mcp}
        <p class="text-sm text-text-secondary">{m.plugins_agent_packages_mcp_warning()}</p>
        <h4 class="text-xs font-semibold">{m.plugins_agent_packages_mcp()}</h4>
        <pre class="overflow-x-auto rounded-control bg-surface-muted p-3 text-xs">{JSON.stringify(
            candidate.mcp,
            null,
            2,
          )}</pre>
      {/if}
      {#if packages.failure}
        <p role="alert" class="text-xs break-words text-danger">{packages.failure}</p>
      {/if}
      <button
        class={APP_BLOCK_BUTTON_PRIMARY_CLASS}
        type="button"
        disabled={operation.type !== 'review'}
        onclick={() => void packages.install()}>{m.plugins_package_install()}</button
      >
    </div>
  {/if}
</BottomSheet>

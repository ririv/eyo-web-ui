<script lang="ts">
  import { Plus, Trash2 } from '@lucide/svelte';
  import { AppTabs, IconButton } from '@ririv/shared-kit-svelte';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import type { McpRegistryBrowser } from '$lib/plugins/mcpRegistryBrowser.svelte';
  import { APP_PILL_TAB_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';

  let { browser }: { browser: McpRegistryBrowser } = $props();

  const options = $derived(browser.sources.map((source) => ({ value: source.id, label: source.label })));

  function promptSource() {
    dialogStore.prompt({
      title: m.plugins_mcp_registry_add_source(),
      message: m.plugins_mcp_registry_add_source_hint(),
      placeholder: 'https://registry.example.com',
      confirmText: m.common_confirm(),
      onConfirm: (value) => {
        try {
          browser.addSource(value ?? '');
        } catch {
          sharedMessageStore.error(m.plugins_mcp_registry_invalid_source());
        }
      },
    });
  }
</script>

<div class="flex items-center gap-2">
  <AppTabs
    tabClass={APP_PILL_TAB_CLASS}
    indicatorClass="rounded-full"
    ariaLabel={m.plugins_mcp_registry_source()}
    class="scrollbar-hide min-w-0 flex-1"
    {options}
    value={browser.source.id}
    onChange={browser.selectSource}
  />
  <div class="flex shrink-0 items-center gap-1">
    {#if !browser.source.builtIn}
      <IconButton
        size="lg"
        title={m.plugins_mcp_registry_remove_source({ name: browser.source.label })}
        onclick={() => browser.removeSource(browser.source.id)}
      >
        <Trash2 size={15} />
      </IconButton>
    {/if}
    <IconButton size="lg" title={m.plugins_mcp_registry_add_source()} onclick={promptSource}>
      <Plus size={15} />
    </IconButton>
  </div>
</div>

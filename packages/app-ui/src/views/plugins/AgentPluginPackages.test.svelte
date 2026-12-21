<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import AppPluginsTab from './AppPluginsTab.svelte';
  import PluginPageScroll from './PluginPageScroll.svelte';

  const props: ComponentProps<typeof AppPluginsTab> = $props();
</script>

<PluginPageScroll label="插件" width="3xl">
  <AppPluginsTab {...props} />
</PluginPageScroll>

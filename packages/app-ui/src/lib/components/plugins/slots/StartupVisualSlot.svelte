<script lang="ts">
  import type { Snippet } from 'svelte';
  import { UiSlot } from '@ririv/app-plugin-runtime';
  import PluginKeyedSlot from './primitives/PluginKeyedSlot.svelte';

  let { builtIn }: { builtIn: Snippet } = $props();
  const renderProps = Object.freeze({});
</script>

<div class="flex size-full items-center justify-center overflow-hidden [contain:paint]">
  <PluginKeyedSlot
    name={UiSlot.StartupVisual}
    entryId={UiSlot.StartupVisual}
    {renderProps}
    fallback={builtIn}
    className="size-full"
  />
</div>

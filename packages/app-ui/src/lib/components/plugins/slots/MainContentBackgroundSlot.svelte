<script lang="ts">
  import { UiSlot } from '@ririv/app-plugin-runtime';
  import PluginListSlot from './primitives/PluginListSlot.svelte';
</script>

<PluginListSlot
  name={UiSlot.MainContentBackground}
  renderProps={{}}
  className="pointer-events-none absolute inset-0 z-0"
/>

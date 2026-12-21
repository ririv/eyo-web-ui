<script lang="ts">
  import { UiSlot } from '@ririv/app-plugin-runtime';
  import { getContext } from 'svelte';
  import { fade } from 'svelte/transition';
  import {
    AGENT_PLUGIN_BACKGROUND_CONTEXT,
    type AgentPluginBackground,
  } from '$lib/plugins/agentPluginBackground';
  import PluginListSlot from './primitives/PluginListSlot.svelte';
  const background = getContext<AgentPluginBackground>(AGENT_PLUGIN_BACKGROUND_CONTEXT);
</script>

<PluginListSlot
  name={UiSlot.ShellBackground}
  renderProps={{}}
  className="pointer-events-none fixed inset-0 z-[-1]"
/>

{#if $background.type === 'image'}
  {#key $background.url}
    <img
      src={$background.url}
      alt=""
      draggable={false}
      class="pointer-events-none fixed inset-0 z-[-1] size-full object-cover"
      in:fade={{ duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180 }}
    />
  {/key}
{/if}

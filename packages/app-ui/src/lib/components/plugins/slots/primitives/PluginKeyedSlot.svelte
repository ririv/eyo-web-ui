<script lang="ts" generics="Name extends UiKeyedSlotName">
  import type { UiKeyedSlotName, UiRenderer, UiSlotPropsMap } from '@ririv/app-plugin-runtime';
  import type { Snippet } from 'svelte';
  import { useAppPluginRuntimeContext } from '$lib/plugins/pluginRuntimeContext';
  import PluginRenderer from '@ririv/app-plugin-runtime/src/svelte/PluginRenderer.svelte';

  let {
    name,
    entryId,
    renderProps,
    fallback,
    className = '',
  }: {
    name: Name;
    entryId: string;
    renderProps: UiSlotPropsMap[Name];
    fallback: Snippet;
    className?: string;
  } = $props();

  const context = useAppPluginRuntimeContext();
  const runtime = context.runtime;
  let revision = $state(0);
  type Entry = Readonly<{ renderer: UiRenderer<UiSlotPropsMap[Name]> }>;
  let entry = $derived.by<Entry | null>(() => {
    void revision;
    if (context.getInfrastructureState() !== 'ready') return null;
    return runtime.uiSlots.get(name, entryId) as Entry | null;
  });

  $effect(() => {
    if (context.getInfrastructureState() !== 'ready') return;
    return runtime.uiSlots.subscribe(() => (revision += 1));
  });
</script>

{#if entry}
  <PluginRenderer renderer={entry.renderer} {renderProps} {className} />
{:else}
  {@render fallback()}
{/if}

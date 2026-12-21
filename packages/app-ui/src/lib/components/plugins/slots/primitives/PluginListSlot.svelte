<script lang="ts" generics="Name extends UiListSlotName">
  import type { UiListSlotName, UiRenderer, UiSlotPropsMap } from '@ririv/app-plugin-runtime';
  import { useAppPluginRuntimeContext } from '$lib/plugins/pluginRuntimeContext';
  import PluginRenderer from '@ririv/app-plugin-runtime/src/svelte/PluginRenderer.svelte';

  let {
    name,
    renderProps,
    tag = 'div',
    className = '',
  }: {
    name: Name;
    renderProps: UiSlotPropsMap[Name];
    tag?: 'div' | 'span';
    className?: string;
  } = $props();

  const context = useAppPluginRuntimeContext();
  const runtime = context.runtime;
  let revision = $state(0);
  type Entry = Readonly<{ id: string; renderer: UiRenderer<UiSlotPropsMap[Name]> }>;
  let entries = $derived.by<Entry[]>(() => {
    void revision;
    if (context.getInfrastructureState() !== 'ready') return [];
    return runtime.uiSlots.list(name) as Entry[];
  });

  $effect(() => {
    if (context.getInfrastructureState() !== 'ready') return;
    return runtime.uiSlots.subscribe(() => (revision += 1));
  });
</script>

{#each entries as entry (entry.id)}
  <PluginRenderer renderer={entry.renderer} {renderProps} {tag} {className} />
{/each}

<script lang="ts">
  import { type UiRenderer } from '@ririv/app-plugin-runtime';
  import PluginRenderer from '@ririv/app-plugin-runtime/src/svelte/PluginRenderer.svelte';
  import FloatingSurface from '$lib/components/ui/FloatingSurface.svelte';
  let { reader, title, anchor, onClose, onExpand }: {
    reader: UiRenderer<unknown>;
    title: string;
    anchor: HTMLElement | Range;
    onClose: () => void;
    onExpand: () => void;
  } = $props();
  const contentProps = Object.freeze({});
</script>

<FloatingSurface {title} {anchor} {onClose} {onExpand} contentScroll="owned">
  <PluginRenderer renderer={reader} renderProps={contentProps} className="flex min-h-0 flex-col" />
</FloatingSurface>

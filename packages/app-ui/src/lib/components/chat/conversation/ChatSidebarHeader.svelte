<script lang="ts">
  import {
    APP_CHAT_HEADER_FRAME_CLASS,
    APP_CHAT_HEADER_ICON_CONTROL_CLASS,
  } from '$lib/styles/appControls';
  import OpenSidebarButton from './OpenSidebarButton.svelte';

  let {
    onOpenSidebar,
    class: className = '',
  }: { onOpenSidebar: () => void; class?: string } = $props();
</script>

<div class="{APP_CHAT_HEADER_FRAME_CLASS} md:hidden {className}">
  <OpenSidebarButton class={APP_CHAT_HEADER_ICON_CONTROL_CLASS} onclick={onOpenSidebar} />
</div>

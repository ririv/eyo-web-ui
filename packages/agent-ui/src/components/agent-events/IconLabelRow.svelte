<script lang="ts">
  import type { Snippet } from 'svelte';
  import { AGENT_EVENT_ICON_CSS_SIZE } from './styles.js';

  let {
    icon,
    children,
    rootClass = '',
    iconClass = '',
    contentClass = '',
  }: {
    icon?: Snippet;
    children: Snippet;
    rootClass?: string;
    iconClass?: string;
    contentClass?: string;
  } = $props();
</script>

<div class="flex w-full items-center text-left {rootClass}">
  <div
    class="mr-2 flex aspect-square shrink-0 items-center justify-center {iconClass}"
    style:width={AGENT_EVENT_ICON_CSS_SIZE}
  >
    {@render icon?.()}
  </div>
  <div class="min-w-0 flex-1 {contentClass}">
    {@render children()}
  </div>
</div>

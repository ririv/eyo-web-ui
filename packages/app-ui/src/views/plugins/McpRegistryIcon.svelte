<script lang="ts">
  import { McpIcon } from '@ririv/agent-ui';

  let { src, size, fallbackSize = size, class: className = '' }: {
    src: string | null; size: number; fallbackSize?: number; class?: string;
  } = $props();
  let failed = $state<string | null>(null);
</script>

{#if src && failed !== src}
  <img
    {src}
    width={size}
    height={size}
    class="shrink-0 rounded-[22%] object-contain {className}"
    alt=""
    draggable="false"
    loading="lazy"
    referrerpolicy="no-referrer"
    onerror={() => (failed = src)}
  />
{:else}
  <McpIcon size={fallbackSize} class="shrink-0 {className}" />
{/if}

<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import AgentViewportOverlay from '$lib/components/agent-viewport-web/AgentViewportOverlay.svelte';
  import AgentViewportUnavailable from '$lib/components/agent-viewport/AgentViewportUnavailable.svelte';
  import { mockViewportUi } from './mockViewportUi.svelte';
  let {
    onReturnToChat,
    ...overlay
  }: ComponentProps<typeof AgentViewportOverlay> & { onReturnToChat: () => void } = $props();
</script>

{#if mockViewportUi.mode.type === 'preview'}
  <AgentViewportOverlay {...overlay} />
{:else}
  <AgentViewportUnavailable
    reason={{ type: 'unsupported' }}
    {onReturnToChat}
    onRetry={() => (mockViewportUi.mode = { type: 'preview' })}
  />
{/if}

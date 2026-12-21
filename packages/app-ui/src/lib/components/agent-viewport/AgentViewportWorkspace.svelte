<script lang="ts">
  import { getContext } from 'svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { SessionOverviewIndex, SessionStatePayload } from '$lib/types';
  import type {
    AgentViewportPanel,
    AgentViewportSurface,
  } from '$lib/viewport/agentViewport.svelte';
  import type { AgentViewportRenderer } from '$lib/viewport/agentViewportRenderer';
  import type { ConversationStatuses } from '$lib/navigation/conversationStatuses.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import NativeAgentViewport from './NativeAgentViewport.svelte';
  import AgentViewportUnavailable from './AgentViewportUnavailable.svelte';
  let {
    renderer,
    threadId,
    session,
    sessions,
    sessionOverview,
    conversationStatuses,
    panel,
    surface,
    onNewConversation,
  }: {
    renderer: AgentViewportRenderer;
    threadId: string;
    session: SessionStatePayload | null;
    sessions: Record<string, SessionStatePayload>;
    sessionOverview: SessionOverviewIndex;
    conversationStatuses: ConversationStatuses;
    panel: AgentViewportPanel;
    surface: AgentViewportSurface;
    onNewConversation: () => void;
  } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  function returnToChat() {
    void bridge.rpc('i-platform/workspace/layout/set', { threadId, layout: 'windowed' }).catch((error) => {
      console.error('切换副屏小窗失败', safeErrorKind(error));
    });
  }
</script>

{#if renderer.type === 'native'}
  {#key threadId}
    <NativeAgentViewport {threadId} {session} {sessionOverview} {conversationStatuses} {panel} {surface} {onNewConversation} />
  {/key}
{:else if renderer.type === 'mock'}
  {#await import('$lib/components/debug/agent-viewport/MockAgentViewport.svelte')}
    <p class="p-4 text-sm text-text-muted">{m.chat_loading()}</p>
  {:then module}
    <module.default
      {threadId}
      {session}
      {sessions}
      {panel}
      {surface}
      onReturnToChat={returnToChat}
    />
  {:catch error}
    <AgentViewportUnavailable
      reason={{ type: 'loadFailed', error }}
      onReturnToChat={returnToChat}
    />
  {/await}
{:else}
  <AgentViewportUnavailable reason={{ type: 'unsupported' }} onReturnToChat={returnToChat} />
{/if}

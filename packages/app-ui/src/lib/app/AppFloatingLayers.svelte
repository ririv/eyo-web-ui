<script lang="ts">
  import { openFloatingConversation } from "$lib/navigation/openSession";
  import { nativeEditorHost } from "$lib/bridge/nativeEditor.svelte";
  import AgentViewportWorkspace from "$lib/components/agent-viewport/AgentViewportWorkspace.svelte";
  import { resolveAgentViewportRenderer } from "$lib/viewport/agentViewportRenderer";
  import { phoneFloating } from "$lib/bridge/phoneFloating.svelte";
  import { MessageContainer } from "@ririv/shared-kit-svelte";
  import { selectConversationInteraction } from "$lib/components/chat/interaction/conversationInteraction";
  import { createFloatingInteractionForm } from "$lib/components/chat/interaction/floatingInteractionForm";
  import { fileChangeApprovalLines } from "$lib/components/chat/interaction/fileChangeApproval";
  import { sharedMessageStore } from "$lib/stores/sharedMessageStore.svelte";
  import * as m from "$lib/paraglide/messages.js";
  import { isMock } from "$lib/bridge/mockMode";
  import type { AppRuntime } from './appRuntime.svelte';
  import type { AppFloatingSurfaces } from './appFloatingSurfaces.svelte';
  import type { AppPageState } from './appPageState.svelte';
  import type { ConversationStatuses } from '$lib/navigation/conversationStatuses.svelte';

  let { runtime, page, floating, conversationStatuses, onNewConversation }: {
    runtime: AppRuntime;
    page: AppPageState;
    floating: AppFloatingSurfaces;
    conversationStatuses: ConversationStatuses;
    onNewConversation: () => void;
  } = $props();
  const { client, hostApprovals } = $derived(runtime);
  const pluginStartup = $derived(runtime.pluginStartup);
  const { compactUi, compactPresentation, mockViewportPresentation, phonePresentation, phonePreparation } =
    $derived(floating);
</script>

{#if pluginStartup.type === 'failed' && !compactUi}
  <div
    class="fixed inset-x-3 top-3 z-[80] mx-auto flex max-w-xl items-center gap-3 rounded-xl border border-border-subtle bg-surface-glass px-3 py-2 text-xs text-text-secondary shadow-app-popover backdrop-blur-xl"
  >
    <div class="min-w-0 flex-1">
      <p class="font-medium text-warning">
        {m.app_plugins_unavailable()}
      </p>
      <p class="mt-0.5 truncate text-text-muted" title={pluginStartup.error.message}>
        {pluginStartup.error.message}
      </p>
    </div>
    <button
      type="button"
      class="shrink-0 rounded-control px-2 py-1 font-medium hover:bg-surface-hover"
      onclick={() => location.reload()}
    >
      {m.app_plugins_retry()}
    </button>
  </div>
{/if}

{#if phonePresentation}
  {#if phonePreparation.type === 'ready' && phonePreparation.requestId === phonePresentation.requestId}
    {#if isMock && !nativeEditorHost.floatingChat}
      {@const target = phonePreparation.threadId}
      {@const interaction = selectConversationInteraction(
        target === null ? null : (page.current[target] ?? null),
        hostApprovals,
      )}
      <div class="fixed right-4 bottom-28 z-30 flex w-80 max-w-[calc(100%-2rem)] flex-col gap-2 rounded-control border border-border-subtle bg-surface-translucent px-3 py-2 text-sm">
        <span>{target === null ? m.floating_assistant_choose_conversation() : page.current[target]?.sessionItem.title}</span>
        {#if interaction && target !== null}
          {@const form = createFloatingInteractionForm(
            client, target, interaction.request,
            interaction.request.type === 'approval'
              ? fileChangeApprovalLines(page.current[target] ?? null, interaction.request.value) : [],
          )}
          {#await import('$lib/components/debug/agent-viewport/MockFloatingInteraction.svelte') then module}
            {#key form.presentation.key}<module.default {form} />{/key}
          {/await}
        {:else}
          <button type="button" class="rounded-control bg-surface-hover px-2 py-1" onclick={() => {
            phoneFloating.close(phonePresentation.requestId);
            void openFloatingConversation(client, target).catch(() =>
              sharedMessageStore.error(m.floating_assistant_failed()),
            );
          }}>{m.agent_viewport_open_chat()}</button>
        {/if}
      </div>
    {/if}
  {/if}
{/if}
{#if mockViewportPresentation && !phonePresentation}
  {#await import('$lib/components/debug/agent-viewport/MockViewportWindow.svelte') then module}
    {#key mockViewportPresentation.threadId}
      <module.default viewport={mockViewportPresentation} />
    {/key}
  {/await}
{/if}
{#if compactPresentation && !phonePresentation}
  <div class="absolute inset-0 flex min-w-0">
  {#each [compactPresentation] as workspace (workspace.threadId)}
  <AgentViewportWorkspace
    renderer={resolveAgentViewportRenderer(isMock, nativeEditorHost.floatingChat)}
    threadId={workspace.threadId}
    session={page.current[workspace.threadId] ?? null}
    sessions={page.current}
    sessionOverview={page.sessionOverview}
    {conversationStatuses}
    panel={workspace.panel}
    surface={workspace.surface}
    {onNewConversation}
  />
  {/each}
  <MessageContainer store={sharedMessageStore} />
  </div>
{/if}

<script lang="ts">
  import { getContext, tick } from 'svelte';
  import { ArrowUp, Square } from '@lucide/svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { SessionStatePayload } from '$lib/types';
  import { createConversationSubmission } from '$lib/components/chat/conversation/conversationSubmission.svelte';
  import ConversationInlineFailure from '$lib/components/chat/conversation/ConversationInlineFailure.svelte';
  import ConversationSendFeedback from '$lib/components/chat/conversation/ConversationSendFeedback.svelte';
  import * as m from '$lib/paraglide/messages.js';
  let {
    threadId,
    session,
    value,
    onValueChange,
  }: {
    threadId: string;
    session: SessionStatePayload;
    value: string;
    onValueChange: (value: string) => void;
  } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const submission = createConversationSubmission({
    bridge,
    getActiveSessionId: () => threadId,
    getSession: () => session,
    getNewSessionIntent: () => ({ type: 'default' }),
    onActivityStarted: () => {},
  });
  submission.observeDelivery();
  let isSubmitting = $state(false);
  let editRevision = 0;
  let textarea = $state<HTMLTextAreaElement>();
  const canSend = $derived(value.trim().length > 0 && !isSubmitting);
  const stopAction = $derived(session.agentTurnRunning && value.trim().length === 0);
  async function resizeTextarea() {
    await tick();
    if (!textarea) return;
    textarea.style.height = '0px';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 72)}px`;
  }
  async function send() {
    const text = value.trim();
    if (!text || isSubmitting) return;
    const target = threadId,
      submittedValue = value,
      submittedRevision = editRevision;
    isSubmitting = true;
    try {
      const accepted = await submission.send({ text, input: [{ type: 'text', text }] });
      if (
        accepted &&
        target === threadId &&
        value === submittedValue &&
        editRevision === submittedRevision
      ) {
        onValueChange('');
        await resizeTextarea();
      }
    } finally {
      isSubmitting = false;
    }
  }
  async function primaryAction() {
    if (isSubmitting) return;
    if (stopAction) {
      isSubmitting = true;
      try {
        await submission.interrupt();
      } finally {
        isSubmitting = false;
      }
      return;
    }
    void send();
  }
  function handleKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void send();
  }
</script>

<div
  data-agent-hit-region
  data-agent-viewport-composer
  class="pointer-events-auto mx-auto w-full max-w-3xl"
>
  {#if submission.failure}
    {@const failure = submission.failure}
    <ConversationSendFeedback {failure} retryDraft={send} runAction={(run) => run()}
      disabled={isSubmitting || (failure.type === 'draft' && !canSend)} />
  {/if}
  {#if submission.generationFailure}
    <ConversationInlineFailure message={submission.generationFailure.message}
      onRetry={submission.generationFailure.retry} disabled={isSubmitting} />
  {/if}
  <div class="flex min-h-12 items-end gap-1 px-3 py-2">
    <textarea
      bind:this={textarea}
      {value}
      rows="1"
      placeholder={session.agentTurnRunning
        ? m.agent_viewport_composer_placeholder_running()
        : m.agent_viewport_composer_placeholder()}
      class="max-h-[72px] min-h-10 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-[16px] leading-5 text-composer-text outline-none placeholder:text-input-placeholder"
      oninput={(event) => {
        editRevision += 1;
        onValueChange(event.currentTarget.value);
        void resizeTextarea();
      }}
      onkeydown={handleKeydown}></textarea>

    <div class="flex h-10 shrink-0 items-center gap-2">
      {#if session.agentTurnRunning}
        <span
          class="hidden items-center gap-1.5 text-[11px] font-medium text-text-secondary min-[380px]:flex"
        >
          <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-accent"></span>
          {m.agent_viewport_composer_running()}
        </span>
      {/if}
      <button
        type="button"
        class="flex h-10 w-10 items-center justify-center rounded-full bg-accent text-primary-button-foreground transition-all active:scale-95 enabled:hover:bg-accent-hover {stopAction ||
        canSend
          ? 'opacity-100 shadow-sm'
          : 'cursor-not-allowed opacity-30'}"
        aria-label={stopAction ? m.input_stop() : m.input_send()}
        disabled={isSubmitting || (!stopAction && !canSend)}
        onclick={primaryAction}
      >
        {#if stopAction}
          <Square size={15} fill="currentColor" />
        {:else}
          <ArrowUp size={19} strokeWidth={2.4} />
        {/if}
      </button>
    </div>
  </div>
</div>

<script lang="ts">
  import { useAgentUiHost } from '../../host.js';
  import type { IncomingConversationQuestion } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';
  import {
    USER_MESSAGE_BUBBLE_CLASS,
    USER_MESSAGE_BUBBLE_WIDTH_CLASS,
  } from '../../styles/userMessageBubble.js';
  import MarkdownReferenceLink from '../markdown/MarkdownReferenceLink.svelte';

  let { question }: { question: IncomingConversationQuestion } = $props();
  const host = useAgentUiHost();
  const href = $derived(host.conversationHref?.(question.fromThreadId));
</script>

<div class="flex w-full justify-end" data-conversation-question>
  <div class="flex min-w-0 flex-col items-end gap-1 {USER_MESSAGE_BUBBLE_WIDTH_CLASS}">
    {#if href}
      <div class="chat-caption-text flex max-w-full items-center gap-1.5 pe-1 text-text-muted">
        <span class="shrink-0">{m.msg_conversation_question_from()}</span>
        <span class="min-w-0"><MarkdownReferenceLink {href} /></span>
      </div>
    {/if}
    <p class="chat-body-text selectable-content m-0 whitespace-pre-wrap {USER_MESSAGE_BUBBLE_CLASS}">
      {question.question}
    </p>
  </div>
</div>

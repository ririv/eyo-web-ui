<script lang="ts">
  import * as m from '../../paraglide/messages.js';
  import type { UserInputAnswerRow } from '../../presentation/userInputAnswerRows.js';
  import {
    USER_MESSAGE_BUBBLE_CLASS,
    USER_MESSAGE_BUBBLE_WIDTH_CLASS,
  } from '../../styles/userMessageBubble.js';

  let { rows }: { rows: UserInputAnswerRow[] } = $props();
</script>

<div class="flex w-full min-w-0 justify-end">
  <div class="min-w-0 {USER_MESSAGE_BUBBLE_WIDTH_CLASS}">
    <dl class="chat-body-text selectable-content space-y-2 {USER_MESSAGE_BUBBLE_CLASS}">
      {#each rows as row (row.id)}
        <div class="space-y-1">
          <dt class="text-[color:var(--color-chat-event-title)]">{row.question}</dt>
          <dd class="whitespace-pre-wrap">
            {row.answer.type === 'secret'
              ? m.chat_request_user_input_secret_answer()
              : row.answer.values.join('\n')}
          </dd>
        </div>
      {/each}
    </dl>
  </div>
</div>

<script lang="ts">
  import { MessageCircleQuestionMark } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import RequestCard from './RequestCard.svelte';
  import RequestCardButton from './RequestCardButton.svelte';
  import RequestChoice from './RequestChoice.svelte';
  import { REQUEST_HINT_CLASS, REQUEST_MULTILINE_FIELD_CLASS, REQUEST_SINGLE_LINE_FIELD_CLASS } from './requestCardStyles.js';
  import type { PendingUserInput, UserInputAnswers } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';

  let {
    pending,
    answers = $bindable(),
    remainingRequests = 0,
    viewportHeight,
    feedback,
    onCancel,
    onSubmit,
  }: {
    pending: PendingUserInput;
    answers: UserInputAnswers;
    remainingRequests?: number;
    viewportHeight: number;
    feedback?: Snippet;
    onCancel: () => void;
    onSubmit: () => void;
  } = $props();

  const formId = $props.id();
</script>

<RequestCard
  title={m.chat_request_user_input_title()}
  icon={MessageCircleQuestionMark}
  {remainingRequests}
  {viewportHeight}
  {feedback}
>
  <div class="flex flex-col gap-4">
    {#each pending.questions as q (q.id)}
      {@const answer = answers[q.id]}
      <div class="flex flex-col gap-1.5">
        {#if pending.questions.length > 1 && q.header}
          <div class={REQUEST_HINT_CLASS}>{q.header}</div>
        {/if}
        <p id="{formId}-{q.id}" class="text-[14px] leading-relaxed text-text-primary">
          {q.question}
        </p>
        {#if answer}
          {#if q.options?.length}
            <div
              class="mt-0.5 flex flex-col gap-1.5"
              role="radiogroup"
              aria-labelledby="{formId}-{q.id}"
            >
              {#each q.options as option (option.label)}
                <RequestChoice
                  type="radio"
                  name="{formId}-{q.id}"
                  label={option.label}
                  description={option.description || undefined}
                  checked={answer.selected.includes(option.label)}
                  onchange={(checked) => (answer.selected = checked ? [option.label] : [])}
                />
              {/each}
            </div>
          {/if}
          {#if q.isSecret}
            <input
              type="password"
              bind:value={answer.other}
              class={REQUEST_SINGLE_LINE_FIELD_CLASS}
              aria-labelledby="{formId}-{q.id}"
              autocomplete="off"
              placeholder={m.chat_request_user_input_placeholder()}
            />
          {:else}
            <textarea
              bind:value={answer.other}
              rows="2"
              class="{REQUEST_MULTILINE_FIELD_CLASS} resize-none"
              aria-labelledby="{formId}-{q.id}"
              placeholder={q.options?.length
                ? m.chat_request_user_input_note_placeholder()
                : m.chat_request_user_input_placeholder()}></textarea>
          {/if}
        {/if}
      </div>
    {/each}
  </div>

  {#snippet actions()}
    <RequestCardButton variant="quiet" icon="close" onclick={onCancel}>
      {m.common_cancel()}
    </RequestCardButton>
    <RequestCardButton variant="primary" icon="check" onclick={onSubmit}>
      {m.common_submit()}
    </RequestCardButton>
  {/snippet}
</RequestCard>

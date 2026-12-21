<script lang="ts">
  import * as m from '$lib/paraglide/messages.js';
  import ConversationInlineFailure from './ConversationInlineFailure.svelte';
  import type { ConversationDeliveryMode, ConversationSendFailure } from './conversationSubmission.svelte';

  let { failure, retryDraft, runAction, disabled }: {
    failure: ConversationSendFailure;
    retryDraft: (delivery: ConversationDeliveryMode) => void | Promise<void>;
    runAction: (retry: () => Promise<void>) => void | Promise<void>;
    disabled: boolean;
  } = $props();

  function retry() {
    if (failure.type === 'draft') return retryDraft(failure.delivery);
    if (failure.type !== 'delivery-pending') return runAction(failure.retry);
  }

  const resendAction = $derived.by(() => {
    if (failure.type !== 'retained-submission' || !failure.resend) return undefined;
    const resend = failure.resend;
    return { label: m.chat_resend_unconfirmed(), run: () => runAction(resend) };
  });
</script>

<ConversationInlineFailure
  message={failure.message}
  detail={failure.type === 'retained-submission' || failure.type === 'delivery-pending' ? failure.text : undefined}
  retryLabel={failure.type === 'retained-submission' ? failure.retryLabel : undefined}
  onRetry={failure.type === 'delivery-pending' ? undefined : retry}
  secondaryAction={resendAction}
  pending={failure.type === 'delivery-pending'} {disabled}
/>

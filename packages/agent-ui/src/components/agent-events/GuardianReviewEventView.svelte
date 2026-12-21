<script lang="ts">
  import { ShieldAlert, ShieldCheck, ShieldEllipsis, ShieldX } from '@lucide/svelte';
  import type { GuardianReviewItem } from '../../model/index.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import { guardianReviewActionText, guardianReviewStatusText } from './guardianReview.js';
  import { AGENT_EVENT_ICON_SIZE, AGENT_EVENT_TITLE_TEXT_CLASS } from './styles.js';

  let { data }: { data: GuardianReviewItem } = $props();

  const statusText = $derived(guardianReviewStatusText(data));
  const actionText = $derived(guardianReviewActionText(data.action));

  const statusClass = $derived.by(() => {
    if (data.status === 'approved') return 'text-success';
    if (data.status === 'inProgress') return 'text-warning';
    if (data.status === 'denied') return 'text-danger';
    return 'text-[var(--color-chat-event-title)]';
  });
</script>

<!-- 独立审批仅展示状态，不提供空的展开入口；工具附着的审批徽标保持独立。 -->
<AgentEventRow
  interactive={false}
  expanded={false}
  showChevron={false}
  showContent={false}
>
  {#snippet icon()}
    {#if data.status === 'approved'}
      <ShieldCheck size={AGENT_EVENT_ICON_SIZE} class={statusClass} strokeWidth={1.8} />
    {:else if data.status === 'inProgress'}
      <ShieldEllipsis size={AGENT_EVENT_ICON_SIZE} class={statusClass} strokeWidth={1.8} />
    {:else if data.status === 'denied'}
      <ShieldX size={AGENT_EVENT_ICON_SIZE} class={statusClass} strokeWidth={1.8} />
    {:else}
      <ShieldAlert size={AGENT_EVENT_ICON_SIZE} class={statusClass} strokeWidth={1.8} />
    {/if}
  {/snippet}
  {#snippet title()}
    <span class="flex min-w-0 items-baseline gap-1.5 {AGENT_EVENT_TITLE_TEXT_CLASS}">
      <span class="shrink-0 font-medium {statusClass}">{statusText}</span>
      <span class="shrink-0 text-[var(--color-chat-event-meta)]" aria-hidden="true">·</span>
      <span class="min-w-0 truncate text-[var(--color-chat-event-title)]" title={actionText}
        >{actionText}</span
      >
    </span>
  {/snippet}
</AgentEventRow>

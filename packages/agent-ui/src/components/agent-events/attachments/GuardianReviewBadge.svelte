<script lang="ts">
  import { ShieldAlert, ShieldCheck, ShieldEllipsis, ShieldX } from '@lucide/svelte';
  import type { GuardianReviewItem } from '../../../model/index.js';
  import { guardianReviewStatusText } from '../guardianReview.js';
  import { AGENT_EVENT_ICON_SIZE } from '../styles.js';
  import AgentEventMetaBadge from './AgentEventMetaBadge.svelte';

  let { data }: { data: GuardianReviewItem } = $props();

  const label = $derived(guardianReviewStatusText(data));

  const iconClass = $derived.by(() => {
    switch (data.status) {
      case 'approved':
        return 'text-success';
      case 'inProgress':
        return 'text-warning';
      case 'timedOut':
      case 'aborted':
        return 'text-text-muted';
      default:
        return 'text-danger';
    }
  });
</script>

<AgentEventMetaBadge {label}>
  {#if data.status === 'approved'}
    <ShieldCheck size={AGENT_EVENT_ICON_SIZE} class={iconClass} strokeWidth={2.2} />
  {:else if data.status === 'inProgress'}
    <ShieldEllipsis size={AGENT_EVENT_ICON_SIZE} class={iconClass} strokeWidth={2.2} />
  {:else if data.status === 'timedOut' || data.status === 'aborted'}
    <ShieldAlert size={AGENT_EVENT_ICON_SIZE} class={iconClass} strokeWidth={2.2} />
  {:else}
    <ShieldX size={AGENT_EVENT_ICON_SIZE} class={iconClass} strokeWidth={2.2} />
  {/if}
</AgentEventMetaBadge>

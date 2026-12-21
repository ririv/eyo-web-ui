<script lang="ts">
  import { X } from '@lucide/svelte';
  import * as m from '../../../paraglide/messages.js';
  import { AGENT_EVENT_ICON_SIZE } from '../styles.js';
  import AgentEventMetaBadge from './AgentEventMetaBadge.svelte';

  let { reason = null }: { reason?: string | null } = $props();

  const label = $derived.by(() => {
    const firstLine = reason
      ?.split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (!firstLine) return m.msg_agent_status_errored();
    return firstLine.length > 120 ? `${firstLine.slice(0, 117)}…` : firstLine;
  });
</script>

<AgentEventMetaBadge {label}>
  <X size={AGENT_EVENT_ICON_SIZE} class="text-danger" strokeWidth={2.2} />
</AgentEventMetaBadge>

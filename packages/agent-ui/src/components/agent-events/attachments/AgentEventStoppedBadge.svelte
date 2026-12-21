<script lang="ts">
  import { Square } from '@lucide/svelte';
  import * as m from '../../../paraglide/messages.js';
  import AgentEventMetaBadge from './AgentEventMetaBadge.svelte';
</script>

<AgentEventMetaBadge label={m.chat_agent_event_stopped()}>
  <Square
    size={11}
    class="text-warning"
    fill="currentColor"
    strokeWidth={1.8}
  />
</AgentEventMetaBadge>

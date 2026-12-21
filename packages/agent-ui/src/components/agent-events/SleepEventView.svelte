<script lang="ts">
  import { CirclePause } from '@lucide/svelte';
  import type { SleepItem } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import { AGENT_EVENT_ICON_CLASS, AGENT_EVENT_ICON_SIZE } from './styles.js';

  let { data, lineClass }: { data: SleepItem; lineClass: string } = $props();

  const seconds = $derived(
    Number.isInteger(data.durationMs / 1000)
      ? String(data.durationMs / 1000)
      : (data.durationMs / 1000).toFixed(1),
  );
</script>

<AgentEventRow
  expanded={false}
  showContent={false}
  interactive={false}
  showChevron={false}
  {lineClass}
>
  {#snippet icon()}
    <CirclePause size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.wait} />
  {/snippet}
  {#snippet title()}
    <ToolCallTitle name={m.chat_sleep()}>
      {#snippet detail()}
        <span class="block min-w-0 truncate">{m.chat_sleep_duration({ seconds })}</span>
      {/snippet}
    </ToolCallTitle>
  {/snippet}
</AgentEventRow>

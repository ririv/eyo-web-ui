<script lang="ts">
  import { Webhook } from '@lucide/svelte';
  import type { HookRunItem } from '../../model/index.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import ToolDetailBlock from './ToolDetailBlock.svelte';
  import ToolDetailCard from './ToolDetailCard.svelte';
  import { hookEventLabel, hookStatusLabel, hookEntryLabel } from './hookLabels.js';
  import {
    AGENT_EVENT_ICON_SIZE,
    AGENT_EVENT_ICON_CLASS,
    AGENT_EVENT_LINE_CLASS,
  } from './styles.js';

  let {
    data,
    expanded,
    onToggle,
  }: {
    data: HookRunItem;
    expanded: boolean;
    onToggle: (event: MouseEvent) => void;
  } = $props();

  const hasDetails = $derived(data.entries.length > 0);
  const failed = $derived(data.status === 'failed' || data.status === 'blocked');
  // 状态说明由钩子提供；没有说明时展示本地化状态，不露出协议值。
  const description = $derived(data.statusMessage?.trim() || hookStatusLabel(data.status));
</script>

<AgentEventRow
  {expanded}
  outcome={data.status === 'stopped' ? { type: 'stopped' } : failed ? { type: 'failed', reason: description } : undefined}
  onclick={onToggle}
  interactive={hasDetails}
  showChevron={hasDetails}
  showContent={expanded && hasDetails}
  lineClass={AGENT_EVENT_LINE_CLASS}
>
  {#snippet icon()}
    <Webhook size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.hook} />
  {/snippet}
  {#snippet title()}
    <ToolCallTitle name={hookEventLabel(data.eventName)}>
      {#snippet detail()}
        <span class="block min-w-0 truncate" title={description}>{description}</span>
      {/snippet}
    </ToolCallTitle>
  {/snippet}
  <div class="pb-1">
    <ToolDetailCard>
      {#each data.entries as entry, index (index)}
        <ToolDetailBlock
          label={hookEntryLabel(entry.kind)}
          content={entry.text}
          tone={entry.kind === 'error' ? 'error' : 'default'}
        />
      {/each}
    </ToolDetailCard>
  </div>
</AgentEventRow>

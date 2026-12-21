<script lang="ts">
  import { contextCompactionIconUrl, SvgIcon } from '@ririv/icons';
  import ConversationStatusDivider from './ConversationStatusDivider.svelte';
  import type { ContextCompactionItem } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';

  let { item }: { item: ContextCompactionItem } = $props();
  const label = $derived.by(() => {
    switch (item.status) {
      case 'running':
        return m.chat_context_compacting();
      case 'completed':
        return m.chat_context_compacted();
      case 'failed':
        return m.chat_context_compaction_failed();
      case 'interrupted':
        return m.chat_context_compaction_interrupted();
    }
  });
</script>

<ConversationStatusDivider {label} animated={item.status === 'running'} decorationColor="var(--color-accent)">
  {#snippet icon()}
    <SvgIcon src={contextCompactionIconUrl} size={16} />
  {/snippet}
</ConversationStatusDivider>

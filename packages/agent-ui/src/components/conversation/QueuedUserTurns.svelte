<script lang="ts">
  import { slide } from 'svelte/transition';
  import { prefersReducedMotion } from 'svelte/motion';
  import { FROSTED_GLASS_SURFACE_CLASS } from '@ririv/shared-kit';
  import { type QueuedTurn } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';
  import ConversationDivider from './ConversationDivider.svelte';
  import QueuedUserTurnBubble from './QueuedUserTurnBubble.svelte';

  let {
    entries,
    activeQueuedSubmissionId = null,
    onManage,
    onRemove,
    onSteer,
  }: {
    entries: QueuedTurn[];
    activeQueuedSubmissionId?: string | null;
    onManage: (queuedSubmissionId: string) => void;
    onRemove: (queuedSubmissionId: string) => void;
    onSteer: (queuedSubmissionId: string) => void;
  } = $props();

  // 收起时保留队列概览，管理状态下在消息流原位展开全部条目。
  let firstEntry = $derived(entries[0]);
  let remainingCount = $derived(Math.max(0, entries.length - 1));
  let expanded = $derived(activeQueuedSubmissionId !== null);
</script>

{#if firstEntry}
  <div class="chat-flow-section w-full min-w-0" data-conversation-queue-anchor>
    <div class="chat-flow-item w-full min-w-0">
      <ConversationDivider class="mb-3" label={m.chat_queue_divider()} />
      <div class="flex w-full justify-end">
        <div class="relative max-w-[85%] min-w-0">
          <QueuedUserTurnBubble
            entry={firstEntry}
            active={firstEntry.id === activeQueuedSubmissionId}
            summary={{ count: entries.length, expanded }}
            {onManage}
            {onRemove}
            {onSteer}
          >
            {#snippet badge()}
              {#if remainingCount > 0 && !expanded}
                <span
                  class="absolute -bottom-2 -left-2 z-10 flex h-5 min-w-5 items-center justify-center rounded-full border border-border-subtle px-1.5 text-[10px] font-semibold text-text-secondary tabular-nums shadow-app-popover {FROSTED_GLASS_SURFACE_CLASS}"
                  aria-hidden="true"
                >
                  +{remainingCount}
                </span>
              {/if}
            {/snippet}
          </QueuedUserTurnBubble>

          {#if expanded && remainingCount > 0}
            <div
              class="flex min-w-full flex-col items-end gap-1.5 pt-1.5"
              transition:slide={{ duration: prefersReducedMotion.current ? 0 : 180, axis: 'y' }}
            >
              {#each entries.slice(1) as entry (entry.id)}
                <QueuedUserTurnBubble
                  {entry}
                  active={entry.id === activeQueuedSubmissionId}
                  {onManage}
                  {onRemove}
                  {onSteer}
                />
              {/each}
            </div>
          {/if}
        </div>
      </div>
    </div>
  </div>
{/if}

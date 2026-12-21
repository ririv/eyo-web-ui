<script lang="ts">
  import { formatCompactDuration } from '../../format/duration.js';
  import CopyButton from '../ui/CopyButton.svelte';
  import * as m from '../../paraglide/messages.js';

  let {
    copyText,
    completedAtMs,
    durationMs,
    keepVisible,
  }: {
    copyText: string;
    completedAtMs: number | null;
    durationMs: number | null;
    keepVisible: boolean;
  } = $props();

  const durationText = $derived(
    durationMs === null
      ? null
      : formatCompactDuration(durationMs, { fractionBelowTenSeconds: true }),
  );
  const durationLabel = $derived(
    durationText ? m.chat_turn_duration({ duration: durationText }) : null,
  );

  function formatMessageTime(value: number) {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  }

  function formatMessageTimeTitle(value: number) {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(value));
  }
</script>

<!-- 整行淡入淡出，保留占位防止消息跳动；触摸端保留直接复制入口。 -->
<div
  class={[
    'chat-agent-turn-footer-controls flex items-center gap-1 text-text-tertiary transition-opacity duration-150 motion-reduce:transition-none',
    !keepVisible &&
      'can-hover:pointer-events-none can-hover:opacity-0 can-hover:group-hover/agent-turn:pointer-events-auto can-hover:group-hover/agent-turn:opacity-100 can-hover:group-focus-within/agent-turn:pointer-events-auto can-hover:group-focus-within/agent-turn:opacity-100',
  ]}
>
  <div class="flex shrink-0 items-center">
    <CopyButton content={copyText} />
  </div>
  <div class="flex min-w-0 items-center gap-1">
    {#if completedAtMs !== null}
      <time
        class="chat-caption-text font-medium select-none"
        datetime={new Date(completedAtMs).toISOString()}
        title={formatMessageTimeTitle(completedAtMs)}
      >
        {formatMessageTime(completedAtMs)}
      </time>
    {/if}
    {#if durationLabel}
      <span class="chat-caption-text font-medium select-none">
        {durationLabel}
      </span>
    {/if}
  </div>
</div>

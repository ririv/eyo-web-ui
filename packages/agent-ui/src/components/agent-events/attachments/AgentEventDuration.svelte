<script lang="ts">
  import { formatCompactDuration } from '../../../format/duration.js';

  let {
    durationMs,
    minimumMs = 1000,
    class: className = 'chat-caption-text shrink-0 font-mono text-[var(--color-chat-event-meta)]',
  }: {
    durationMs: number | null;
    minimumMs?: number;
    class?: string;
  } = $props();

  const durationText = $derived(
    durationMs !== null && durationMs >= minimumMs ? formatCompactDuration(durationMs) : null,
  );
</script>

{#if durationText}
  <!-- 继承标题行的基线对齐，但小字行高按自身字号计算，避免耗时出现时撑高整行。 -->
  <span class="leading-none whitespace-nowrap {className}">{durationText}</span>
{/if}

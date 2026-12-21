<script lang="ts">
  import { ChevronRight } from '@lucide/svelte';
  import { foregroundHover } from '@ririv/shared-kit';
  import { formatCompactDuration } from '../../format/duration.js';
  import * as m from '../../paraglide/messages.js';

  let {
    expanded,
    durationMs,
    onclick,
  }: {
    expanded: boolean;
    durationMs: number | null;
    onclick: (event: MouseEvent) => void;
  } = $props();

  const durationText = $derived(
    durationMs === null
      ? null
      : formatCompactDuration(durationMs, { fractionBelowTenSeconds: true }),
  );
</script>

<!-- 用本轮耗时概括工作过程；历史数据缺少耗时时只保留中性标题。 -->
<button
  type="button"
  class="chat-turn-activity-disclosure inline-flex min-h-8 max-w-full items-center gap-1 text-left text-[13px] font-normal text-text-tertiary"
  aria-expanded={expanded}
  use:foregroundHover
  {onclick}
>
  <span data-foreground-tint class="truncate transition-colors duration-[var(--motion-fast)]">
    {durationText
      ? m.chat_turn_activity_duration({ duration: durationText })
      : m.chat_turn_activity_summary()}
  </span>
  <ChevronRight
    data-foreground-tint
    size={14}
    class="shrink-0 text-text-tertiary transition-transform duration-[var(--motion-fast)] {expanded
      ? 'rotate-90'
      : ''}"
  />
</button>

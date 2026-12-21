<script lang="ts">
  import MarkdownContent from '../markdown/MarkdownContent.svelte';
  import AgentEventRow from './AgentEventRow.svelte';
  import ToolDetailScrollArea from './ToolDetailScrollArea.svelte';
  import AgentEventDuration from './attachments/AgentEventDuration.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import type { MarkdownBlock } from '../../markdown/index.js';
  import type { ReasoningTiming } from '../../model/index.js';
  import {
    AGENT_EVENT_ICON_CLASS,
    AGENT_EVENT_ICON_SIZE,
    AGENT_EVENT_LINE_CLASS,
  } from './styles.js';
  import * as m from '../../paraglide/messages.js';

  let {
    blocks,
    timing,
    expanded,
    onToggle,
  }: {
    blocks: MarkdownBlock[];
    timing?: ReasoningTiming;
    expanded: boolean;
    onToggle: (event: MouseEvent) => void;
  } = $props();

  const hasContent = $derived(blocks.length > 0);
  const startedAtMs = $derived(timing?.type === 'running' ? timing.startedAtMs : null);
  let elapsedMs = $state(0);

  $effect(() => {
    if (startedAtMs === null) return;
    const start = startedAtMs;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      // 只在整秒更新；重挂载和后台节流后按起点计算，不累计定时器误差。
      const delta = Math.max(0, Date.now() - start);
      elapsedMs = delta - delta % 1000;
      timer = setTimeout(tick, 1000 - delta % 1000);
    }
    tick();
    return () => clearTimeout(timer);
  });

  const durationMs = $derived(
    timing?.type === 'finished' ? timing.durationMs : startedAtMs === null ? null : elapsedMs,
  );
</script>

{#snippet reasoningIcon()}
  <svg
    viewBox="0 0 1024 1024"
    width={AGENT_EVENT_ICON_SIZE}
    height={AGENT_EVENT_ICON_SIZE}
    aria-hidden="true"
    class="fill-current {AGENT_EVENT_ICON_CLASS.reasoning}"
  >
    <path
      d="M477.035372 114.953403a42.800347 42.800347 0 0 1 32.492767 32.492767l11.672822 52.561829a386.909673 386.909673 0 0 0 293.663622 293.663623l52.561829 11.672822a42.800347 42.800347 0 0 1 0 83.621092l-52.493567 11.536297A386.909673 386.909673 0 0 0 521.269223 894.30198l-11.741084 52.561829a42.800347 42.800347 0 0 1-83.484568 0l-11.809346-52.630091a386.909673 386.909673 0 0 0-293.527098-293.458836L68.077036 589.170322a42.800347 42.800347 0 0 1 0-83.621092l52.561829-11.741084a386.909673 386.909673 0 0 0 293.59536-293.731884l11.809346-52.56183a42.800347 42.800347 0 0 1 50.991801-32.492767z m-9.283648 208.882075l-1.365242 3.003533A478.995267 478.995267 0 0 1 247.469876 545.619092l-3.003533 1.433504 3.003533 1.501767a478.995267 478.995267 0 0 1 218.916606 218.848343l1.29698 2.867009 1.501766-2.867009a478.995267 478.995267 0 0 1 218.848344-218.984867l2.867009-1.365243-2.867009-1.365242a478.995267 478.995267 0 0 1-218.916606-218.916605l-1.365242-2.935271zM812.475409 0.068262c29.147923-1.911339 15.427238 68.330378 60.548497 112.018132 45.121259 43.756016 115.362976 28.601827 117.137791 60.070662 1.706553 31.468835-71.675222 26.076128-109.833745 67.10166-38.226785 41.230318-29.898807 102.393174-61.231118 103.89494-31.195787 1.501767-13.85721-62.186788-63.483767-105.123658-49.69482-43.005133-108.741551-30.991001-108.741551-61.572429 0-30.64969 64.712486-12.696754 108.058929-59.183254 43.687754-46.213452 28.39704-115.362976 57.544964-117.274315v0.068262z"
    ></path>
  </svg>
{/snippet}

<AgentEventRow
  expanded={hasContent && expanded}
  onclick={onToggle}
  interactive={hasContent}
  showChevron={hasContent}
  lineClass={AGENT_EVENT_LINE_CLASS}
  contentClass="pb-1 text-xs leading-relaxed text-[var(--color-chat-event-detail)]"
>
  {#snippet icon()}
    {@render reasoningIcon()}
  {/snippet}
  {#snippet title()}
    <ToolCallTitle name={m.msg_reasoning()}>
      {#snippet trailing()}
        <AgentEventDuration {durationMs} minimumMs={0} />
      {/snippet}
    </ToolCallTitle>
  {/snippet}
  <ToolDetailScrollArea label={m.msg_reasoning()} fadeEdges>
    <MarkdownContent
      {blocks}
      class="prose prose-sm max-w-none opacity-80 dark:prose-invert [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
    />
  </ToolDetailScrollArea>
</AgentEventRow>

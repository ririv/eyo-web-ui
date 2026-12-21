<script lang="ts">
  import { ExecStatus, type ClientToolCall } from '../../model/index.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import AgentEventDuration from './attachments/AgentEventDuration.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import ToolOutputImage from './attachments/ToolOutputImage.svelte';
  import GeneralToolDetails from './tool-presets/general/GeneralToolDetails.svelte';
  import { generalToolPreset } from './tool-presets/general/presets.js';
  import PlatformToolDetails from './tool-presets/platform/PlatformToolDetails.svelte';
  import { clientToolArguments } from './tool-arguments/clientToolArguments.js';
  import { platformToolPreset } from './tool-presets/platform/presets.js';
  import { platformDetails } from './tool-presets/platform/results.js';
  import {
    AGENT_EVENT_CURRENT_ICON_TEXT_CLASS,
    AGENT_EVENT_ICON_SIZE,
    AGENT_EVENT_SCOPE_CLASS,
    CLIENT_TOOL_GROUP_SCOPE_CLASS,
  } from './styles.js';

  let {
    data,
    expanded,
    lineClass,
    onToggle,
  }: {
    data: ClientToolCall;
    expanded: boolean;
    lineClass: string;
    onToggle: (event: MouseEvent) => void;
  } = $props();

  const platform = $derived(platformToolPreset(data));
  const general = $derived(generalToolPreset(data));
  const Icon = $derived(platform?.icon ?? general.icon);
  const name = $derived(platform?.context ?? general.title);
  const detailText = $derived(platform?.title ?? general.detail);
  const details = $derived(platform ? platformDetails(data, platform.details) : null);
  const colorScope = $derived(platform
    ? CLIENT_TOOL_GROUP_SCOPE_CLASS[platform.colorGroup]
    : AGENT_EVENT_SCOPE_CLASS.clientTool);
  const hasTextDetails = $derived(
    details
      ? details.rows.length > 0 || details.sections.length > 0
      : data.presentation.type === 'command' || data.presentation.arguments !== null || Boolean(data.output),
  );
  const hasImages = $derived(data.imageUrls.length > 0);
  const hasDetails = $derived(hasTextDetails || hasImages);
</script>

<AgentEventRow
  {expanded}
  class={colorScope}
  outcome={data.status === ExecStatus.Failed ? { type: 'failed' } : undefined}
  showContent={expanded && hasDetails}
  interactive={!platform || hasDetails}
  showChevron={!platform || hasDetails}
  rawArguments={clientToolArguments(data)}
  onclick={onToggle}
  {lineClass}
>
  {#snippet icon()}
    <Icon size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_CURRENT_ICON_TEXT_CLASS} />
  {/snippet}
  {#snippet title()}
    {#snippet detail()}
      <span class="block min-w-0 truncate">{detailText}</span>
    {/snippet}
    <ToolCallTitle {name} title={platform ? undefined : general.tooltip} detail={detailText ? detail : undefined}>
      {#snippet trailing()}
        <AgentEventDuration durationMs={data.durationMs} />
      {/snippet}
    </ToolCallTitle>
  {/snippet}
  <div class="flex flex-col gap-2 pb-1">
    {#if hasTextDetails}
      {#if details}
        <PlatformToolDetails {details} />
      {:else}
        <GeneralToolDetails {data} />
      {/if}
    {/if}
    {#if hasImages}
      <div class="flex flex-wrap items-start gap-2">
        {#each data.imageUrls as src, index (index)}
          {#key src}
            <ToolOutputImage {src} />
          {/key}
        {/each}
      </div>
    {/if}
  </div>
</AgentEventRow>

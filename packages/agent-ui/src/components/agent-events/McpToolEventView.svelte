<script lang="ts">
  import { ExecStatus, type McpToolCall } from '../../model/index.js';
  import McpToolServerIcon from './McpToolServerIcon.svelte';
  import * as m from '../../paraglide/messages.js';
  import {
    formatMcpJson,
    mcpResultDetails,
    mcpToolCallStatus,
  } from '../../presentation/mcpToolCall.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import AgentEventDuration from './attachments/AgentEventDuration.svelte';
  import ToolDetailBlock from './ToolDetailBlock.svelte';
  import ToolDetailCard from './ToolDetailCard.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import { toolArguments, toolTextResult } from './tool-arguments/arguments.js';

  let {
    data,
    expanded,
    lineClass,
    onToggle,
  }: {
    data: McpToolCall;
    expanded: boolean;
    lineClass: string;
    onToggle: (event: MouseEvent) => void;
  } = $props();

  // 进度更新会换整条事件快照；图标只订阅不会随进度变化的服务身份。
  const serverName = $derived(data.server);
  const serverEnvironmentId = $derived(data.environmentId);
  const status = $derived(mcpToolCallStatus(data));
  const argumentsText = $derived(formatMcpJson(data.arguments));
  const terminalState = $derived(data.state.type === 'running' ? null : data.state);
  const resultDetails = $derived(mcpResultDetails(terminalState?.result ?? null));
  const rawResult = $derived(terminalState?.result
    ? { type: 'json' as const, value: { ...terminalState.result } }
    : toolTextResult(terminalState?.type === 'failed' ? terminalState.errorMessage : null));
  const durationMs = $derived(terminalState?.durationMs ?? null);
  const hasDetails = $derived(
    Boolean(
      argumentsText ||
      (data.state.type === 'running' && data.state.progressMessage) ||
      resultDetails.content ||
      resultDetails.structuredContent ||
      (data.state.type === 'failed' && data.state.errorMessage),
    ),
  );
</script>

<AgentEventRow
  {expanded}
  rawArguments={toolArguments(data.arguments, { result: rawResult })}
  outcome={status === ExecStatus.Failed
    ? { type: 'failed', reason: data.state.type === 'failed' ? data.state.errorMessage : null }
    : undefined}
  guardianReview={data.guardianReview}
  showContent={expanded && hasDetails}
  onclick={onToggle}
  {lineClass}
>
  {#snippet icon()}
    <McpToolServerIcon name={serverName} environmentId={serverEnvironmentId} />
  {/snippet}
  {#snippet title()}
    <ToolCallTitle name={data.server}>
      {#snippet detail()}
        <span class="block min-w-0 truncate">{data.tool}</span>
      {/snippet}
      {#snippet trailing()}
        <AgentEventDuration {durationMs} />
      {/snippet}
    </ToolCallTitle>
  {/snippet}
  <div class="pb-1">
    <ToolDetailCard>
      {#if argumentsText}
        <ToolDetailBlock label={m.msg_mcp_arguments()} content={argumentsText} />
      {/if}
      {#if data.state.type === 'running' && data.state.progressMessage}
        <ToolDetailBlock label={m.msg_mcp_progress()} content={data.state.progressMessage} />
      {/if}
      {#if resultDetails.content}
        <ToolDetailBlock label={m.msg_mcp_result()} content={resultDetails.content} />
      {/if}
      {#if resultDetails.structuredContent}
        <ToolDetailBlock
          label={m.msg_mcp_structured_result()}
          content={resultDetails.structuredContent}
        />
      {/if}
      {#if data.state.type === 'failed' && data.state.errorMessage}
        <ToolDetailBlock label={m.msg_mcp_error()} content={data.state.errorMessage} tone="error" />
      {/if}
    </ToolDetailCard>
  </div>
</AgentEventRow>

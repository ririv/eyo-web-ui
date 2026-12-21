<script lang="ts">
  import { ExecStatus, type Exec } from '../../model/index.js';
  import { commandActionAgentEventTitle } from '../../presentation/commandActions.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import AgentEventDuration from './attachments/AgentEventDuration.svelte';
  import TerminalIcon from '../ui/TerminalIcon.svelte';
  import TerminalBlock from './TerminalBlock.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import { toolArguments, toolTextResult } from './tool-arguments/arguments.js';
  import {
    AGENT_EVENT_ICON_CLASS,
    AGENT_EVENT_ICON_SIZE,
  } from './styles.js';

  let {
    data,
    expanded,
    lineClass,
    onToggle,
  }: {
    data: Exec;
    expanded: boolean;
    lineClass: string;
    onToggle: (event: MouseEvent) => void;
  } = $props();

  const command = $derived(data.displayCommand ?? data.command);
  let toolTitle = $derived(commandActionAgentEventTitle(data.commandActions, command));
</script>

<AgentEventRow
  {expanded}
  rawArguments={toolArguments({ command: data.command, cwd: data.cwd }, { result: toolTextResult(data.output) })}
  outcome={data.status === ExecStatus.Failed
    ? { type: 'failed', reason: data.exitCode === null ? null : `exit ${data.exitCode}` }
    : undefined}
  guardianReview={data.guardianReview}
  onclick={onToggle}
  buttonClass="group/exec"
  {lineClass}
>
  {#snippet icon()}
    <TerminalIcon size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.exec} />
  {/snippet}
  {#snippet title()}
    <ToolCallTitle name={toolTitle.name}>
      {#snippet detail()}
        <span class="block min-w-0 truncate">{toolTitle.detail}</span>
      {/snippet}
      {#snippet trailing()}
        <AgentEventDuration durationMs={data.durationMs} />
      {/snippet}
    </ToolCallTitle>
  {/snippet}
  <TerminalBlock {command} output={data.output} exitCode={data.exitCode} />
</AgentEventRow>

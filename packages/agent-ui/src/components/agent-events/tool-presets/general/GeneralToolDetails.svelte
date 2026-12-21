<script lang="ts">
  import type { ClientToolCall } from '../../../../model/index.js';
  import * as m from '../../../../paraglide/messages.js';
  import TerminalBlock from '../../TerminalBlock.svelte';
  import ToolDetailBlock from '../../ToolDetailBlock.svelte';
  import ToolDetailCard from '../../ToolDetailCard.svelte';

  let { data }: { data: ClientToolCall } = $props();
</script>

<ToolDetailCard>
  {#if data.presentation.type === 'command'}
    {#if data.presentation.workdir}
      <ToolDetailBlock
        label={m.msg_dynamic_tool_working_directory()}
        content={data.presentation.workdir}
      />
    {/if}
    <TerminalBlock command={data.presentation.command} output={data.output} surface={false} />
  {:else}
    {#if data.presentation.arguments !== null}
      <ToolDetailBlock label={m.msg_mcp_arguments()} content={JSON.stringify(data.presentation.arguments, null, 2)} />
    {/if}
    {#if data.output}
      <ToolDetailBlock label={m.msg_mcp_result()} content={data.output} />
    {/if}
  {/if}
</ToolDetailCard>

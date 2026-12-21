<script lang="ts">
  import { DialogSurface } from '@ririv/shared-kit-svelte';
  import * as m from '../../../paraglide/messages.js';
  import type { ToolArgumentsSheet } from '../../../host.js';
  import CopyButton from '../../ui/CopyButton.svelte';
  import ToolDetailBlock from '../ToolDetailBlock.svelte';
  import ToolDetailCard from '../ToolDetailCard.svelte';
  import { formatRawToolArguments, formatToolResultDetail, type RawToolArguments } from './arguments.js';

  let { phase, source, Sheet, onClose, onAfterClose }: {
    phase: 'closed' | 'open' | 'closing';
    source: RawToolArguments;
    Sheet?: ToolArgumentsSheet;
    onClose: () => void;
    onAfterClose?: () => void;
  } = $props();
  const open = $derived(phase === 'open');
  const text = $derived(phase !== 'closed' ? formatRawToolArguments(source) : null);
  const result = $derived(phase !== 'closed' && source.result !== null ? formatToolResultDetail(source.result) : null);
  let content = $state<HTMLDivElement>();
</script>

{#snippet copyAction()}
  {#if text !== null}
    <CopyButton
      content={text}
      title={m.msg_tool_copy_arguments()}
      selectionRoot={content}
      class="[--copy-button-width:32px] [--copy-button-height:32px]"
    />
  {/if}
{/snippet}

{#snippet argumentContent()}
  {#if text !== null}
    <div bind:this={content} class="selectable-content min-w-0 px-3 py-3">
      <ToolDetailCard surface="outline">
        <ToolDetailBlock label={m.msg_mcp_arguments()} content={text} />
        {#if result !== null}
          <ToolDetailBlock label={m.msg_mcp_result()} content={result} />
        {/if}
      </ToolDetailCard>
    </div>
  {/if}
{/snippet}

{#if Sheet}
  <Sheet isOpen={open} label={m.msg_tool_raw_arguments_title()} {onClose} {onAfterClose} actions={copyAction}>
    {@render argumentContent()}
  </Sheet>
{:else}
  <DialogSurface
    isOpen={open} title={m.msg_tool_raw_arguments_title()} closeLabel={m.common_close()}
    size="wide" portalTarget="body" {onClose} {onAfterClose} actions={copyAction}
  >
    {@render argumentContent()}
  </DialogSurface>
{/if}

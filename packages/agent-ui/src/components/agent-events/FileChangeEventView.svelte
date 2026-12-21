<script lang="ts">
  import { PencilLine } from '@lucide/svelte';
  import { ExecStatus, type FileChange } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';
  import OverlayScrollbar from '../ui/OverlayScrollbar.svelte';
  import { overflowFade } from '@ririv/shared-kit-svelte';
  import AgentEventRow from './AgentEventRow.svelte';
  import FileChangeDiffViewer from './FileChangeDiffViewer.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import {
    AGENT_EVENT_DETAIL_TEXT_CLASS,
    AGENT_EVENT_ICON_CLASS,
    AGENT_EVENT_ICON_SIZE,
    AGENT_EVENT_TITLE_TEXT_CLASS,
  } from './styles.js';

  let {
    data,
    expanded,
    lineClass,
    onToggle,
  }: {
    data: FileChange;
    expanded: boolean;
    lineClass: string;
    onToggle: (event: MouseEvent) => void;
  } = $props();

  const changes = $derived(data.changes);
  const fileNames = $derived(changes.map((change) => fileName(change.path)));
  const titleLabel = $derived(
    fileNames.length > 0
      ? `${m.msg_file_change_updated()} ${fileNames.join(' ')}`
      : m.msg_file_change_updated(),
  );
  let fileNamesElement = $state<HTMLSpanElement | null>(null);
  const fileNamesControlId = $props.id();

  function fileName(path: string) {
    return path.split('/').pop() || path;
  }
</script>

<AgentEventRow
  {expanded}
  outcome={data.status === ExecStatus.Failed ? { type: 'failed' } : undefined}
  guardianReview={data.guardianReview}
  onclick={onToggle}
  {lineClass}
>
  {#snippet icon()}
    <PencilLine size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.file} />
  {/snippet}
  {#snippet title()}
    {#if fileNames.length > 0}
      <ToolCallTitle name={m.msg_file_change_updated()} title={titleLabel}>
        {#snippet detail()}
          <!-- 必须显式使用块级定位容器：Safari/WebKit 会把内联定位容器中的绝对定位横向轨道计算为 0 宽。 -->
          <span class="relative block min-w-0 flex-1 overflow-hidden">
            <span
              bind:this={fileNamesElement}
              use:overflowFade
              id={fileNamesControlId}
              class="file-name-track flex gap-3 overflow-x-auto whitespace-nowrap"
            >
              {#each fileNames as name, index (`${name}:${index}`)}
                <span class="shrink-0 transition-colors hover:text-text-secondary">
                  {name}
                </span>
              {/each}
            </span>
            <OverlayScrollbar
              container={fileNamesElement}
              controls={fileNamesControlId}
              label={m.scrollbar_file_list()}
              orientation="horizontal"
              mode="indicator"
              class="file-name-scroll-indicator"
            />
          </span>
        {/snippet}
      </ToolCallTitle>
    {:else}
      <ToolCallTitle name={m.msg_file_change_updated()} title={titleLabel} />
    {/if}
  {/snippet}
  {#if changes.length > 0}
    <FileChangeDiffViewer {changes} mode="summary" />
  {:else}
    <div class={AGENT_EVENT_DETAIL_TEXT_CLASS}>{m.msg_no_output()}</div>
  {/if}
</AgentEventRow>

<style>
  .file-name-track {
    scrollbar-width: none;
  }

  .file-name-track::-webkit-scrollbar {
    display: none;
  }
</style>

<script lang="ts">
  import { AppListRow } from '@ririv/shared-kit-svelte';
  import type { BackgroundTask } from '../../model/index.js';
  import {
    AGENT_EVENT_CODE_TEXT_CLASS,
    AGENT_EVENT_DETAIL_DIVIDER_CLASS,
    TERMINAL_ROW_BLOCK_PADDING_CLASS,
  } from '../agent-events/styles.js';
  import TerminalStopButton from './TerminalStopButton.svelte';

  let { tasks, onOpen, onStop }: {
    tasks: BackgroundTask[];
    onOpen: (id: string) => void;
    onStop: (id: string) => void;
  } = $props();
</script>

<!-- 列表首行与详情命令紧贴同一个标题栏，分隔线都画在下一行顶部。 -->
<ul class="m-0 list-none pb-1">
  {#each tasks as task, index (task.id)}
    <li class="flex min-w-0 items-center px-2 {index > 0 ? AGENT_EVENT_DETAIL_DIVIDER_CLASS : ''}">
      <AppListRow class="min-w-0 flex-1 px-1 {TERMINAL_ROW_BLOCK_PADDING_CLASS}" onclick={() => onOpen(task.id)}>
        <span class="block truncate {AGENT_EVENT_CODE_TEXT_CLASS}" title={task.command}>{task.command}</span>
      </AppListRow>
      <TerminalStopButton onclick={() => onStop(task.id)} />
    </li>
  {/each}
</ul>

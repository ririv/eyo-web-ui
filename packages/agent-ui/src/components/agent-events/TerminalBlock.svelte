<script lang="ts">
  import { renderAnsi } from '../../markdown/index.js';
  import * as m from '../../paraglide/messages.js';
  import {
    AGENT_EVENT_CODE_TEXT_CLASS,
    AGENT_EVENT_DETAIL_MONO_TEXT_CLASS,
    AGENT_EVENT_DETAIL_SURFACE_CLASS,
    AGENT_EVENT_META_TEXT_CLASS,
    TERMINAL_ROW_BLOCK_PADDING_CLASS,
  } from './styles.js';
  import TerminalBlockRow from './TerminalBlockRow.svelte';
  import ToolDetailScrollArea from './ToolDetailScrollArea.svelte';

  let {
    command,
    output,
    maxLines,
    exitCode = null,
    surface = true,
  }: {
    command: string;
    /** 命令输出。为空时显示占位文案，保持与时间线一致。 */
    output: string | null | undefined;
    /** 命令和结果共用的可见行数上限。 */
    maxLines?: number;
    /** 命令结束后的退出码；协议未提供时不显示。 */
    exitCode?: number | null;
    /**
     * 是否自带卡片表面。嵌在已有浮层/卡片里时传 false，
     * 只保留命令与输出的排版，避免出现「卡中卡」的双层背景。
     */
    surface?: boolean;
  } = $props();

  let showFailedResult = $derived(exitCode !== null && exitCode !== 0);
</script>

<!-- 终端执行块：命令行 + 输出，时间线与任务面板共用同一套呈现。 -->
<div class={surface ? `overflow-hidden ${AGENT_EVENT_DETAIL_SURFACE_CLASS}` : ''}>
  <TerminalBlockRow
    label={m.chat_terminal_command()}
    copyLabel={m.chat_terminal_copy_command()}
    copyContent={command}
    class="px-3 {TERMINAL_ROW_BLOCK_PADDING_CLASS} {AGENT_EVENT_CODE_TEXT_CLASS}"
    contentClass="[overflow-wrap:anywhere]"
  >
    <ToolDetailScrollArea label={m.chat_terminal_command()} {maxLines}>
      <div class="whitespace-pre-wrap">{command}</div>
    </ToolDetailScrollArea>
  </TerminalBlockRow>
  <TerminalBlockRow
    label={m.chat_terminal_output()}
    copyLabel={m.chat_terminal_copy_output()}
    copyContent={output || null}
    divided
    class="px-3 {TERMINAL_ROW_BLOCK_PADDING_CLASS}"
  >
    <ToolDetailScrollArea label={m.chat_terminal_output()} {maxLines} streamedText={output ?? ''}>
      <div class={AGENT_EVENT_DETAIL_MONO_TEXT_CLASS}>
        {@html renderAnsi(output || m.msg_no_output())}
      </div>
    </ToolDetailScrollArea>
    <!-- 退出码属于执行结果，跟在输出后面；失败已由标题行的红色标记表达，这里只用中性色补充数值。 -->
    {#if showFailedResult}
      <div class="chat-caption-text mt-1 {AGENT_EVENT_META_TEXT_CLASS}">
        {m.chat_terminal_exit_code({ code: String(exitCode) })}
      </div>
    {/if}
  </TerminalBlockRow>
</div>

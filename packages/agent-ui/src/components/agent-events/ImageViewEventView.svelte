<script lang="ts">
  import { Image } from '@lucide/svelte';
  import type { ImageViewItem } from '../../model/index.js';
  import { useAgentUiHost } from '../../host.js';
  import * as m from '../../paraglide/messages.js';
  import AgentEventRow from './AgentEventRow.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import ToolOutputImage from './attachments/ToolOutputImage.svelte';
  import { toolArguments } from './tool-arguments/arguments.js';
  import {
    AGENT_EVENT_ICON_CLASS,
    AGENT_EVENT_ICON_SIZE,
    AGENT_EVENT_LINE_CLASS,
  } from './styles.js';

  let {
    item,
    expanded,
    onToggle,
  }: {
    item: ImageViewItem;
    expanded: boolean;
    onToggle: (event: MouseEvent) => void;
  } = $props();

  const host = useAgentUiHost();
  // 同一个文件不随会话设置发布重新加载，否则展开区会短暂换成加载提示。
  const path = $derived(item.path);
  const fileName = $derived(path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1));
  const preview = $derived(host.localFileUrl(path));
</script>

<AgentEventRow
  {expanded}
  rawArguments={toolArguments({ path: item.path })}
  onclick={onToggle}
  lineClass={AGENT_EVENT_LINE_CLASS}
>
  {#snippet icon()}
    <Image size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.image} />
  {/snippet}
  {#snippet title()}
    <ToolCallTitle name={m.msg_image_view()} title={fileName}>
      {#snippet detail()}
        <span class="block min-w-0 truncate font-mono">{fileName}</span>
      {/snippet}
    </ToolCallTitle>
  {/snippet}
  {#await preview}
    <p class="chat-caption-text text-text-muted" role="status">{m.msg_image_preview_loading()}</p>
  {:then { url }}
    {#key url}<ToolOutputImage src={url} />{/key}
  {:catch}
    <p class="chat-caption-text text-text-muted" role="status">{m.msg_image_preview_load_failed()}</p>
  {/await}
</AgentEventRow>

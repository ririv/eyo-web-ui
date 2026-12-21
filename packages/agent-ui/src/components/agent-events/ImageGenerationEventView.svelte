<script lang="ts">
  import { Image } from '@lucide/svelte';
  import type { ImageGenerationItem } from '../../model/index.js';
  import { useAgentUiHost } from '../../host.js';
  import * as m from '../../paraglide/messages.js';
  import RunningIcon from '../ui/RunningIcon.svelte';
  import AgentEventRow from './AgentEventRow.svelte';
  import ToolCallTitle from './ToolCallTitle.svelte';
  import ToolDetailBlock from './ToolDetailBlock.svelte';
  import ToolDetailCard from './ToolDetailCard.svelte';
  import {
    AGENT_EVENT_ICON_CLASS,
    AGENT_EVENT_ICON_SIZE,
    AGENT_EVENT_IMAGE_PREVIEW_SIZE,
    AGENT_EVENT_LINE_CLASS,
  } from './styles.js';

  let {
    item,
    expanded,
    onToggle,
  }: {
    item: ImageGenerationItem;
    expanded: boolean;
    onToggle: (event: MouseEvent) => void;
  } = $props();

  const host = useAgentUiHost();
  const ImageViewer = $derived(host.imagePreview?.());
  const savedPath = $derived(item.savedPath);
  type PreviewState =
    | { type: 'none' }
    | { type: 'loading' }
    | { type: 'ready'; url: string }
    | { type: 'failed'; message: string };
  let preview = $state<PreviewState>({ type: 'none' });
  let viewerOpen = $state(false);
  let thumbnail = $state<HTMLImageElement>();
  $effect(() => {
    if (!ImageViewer) viewerOpen = false;
  });

  // result 是图片的 Base64 数据，不能作为文字详情或大图说明展示。
  const description = $derived(item.revisedPrompt ?? '');
  const hasDetails = $derived(Boolean(item.revisedPrompt || item.savedPath));
  const failureReason = $derived(
    item.status === 'failed'
      ? m.msg_image_generation_failed()
      : preview.type === 'failed'
        ? m.msg_image_preview_load_failed()
        : null,
  );

  $effect(() => {
    const path = savedPath;
    let cancelled = false;
    preview = path ? { type: 'loading' } : { type: 'none' };
    viewerOpen = false;

    if (!path) return;

    host
      .localFileUrl(path)
      .then(({ url }) => {
        if (cancelled) return;
        preview = { type: 'ready', url };
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        preview = {
          type: 'failed',
          message: error instanceof Error ? error.message : String(error),
        };
      });
    // 路径更新或组件卸载后，旧请求不能覆盖当前预览。
    return () => {
      cancelled = true;
    };
  });

  function openViewer() {
    viewerOpen = true;
  }

  function closeViewer() {
    viewerOpen = false;
  }
</script>

<AgentEventRow
  {expanded}
  outcome={failureReason ? { type: 'failed', reason: failureReason } : undefined}
  onclick={onToggle}
  interactive={hasDetails}
  showChevron={hasDetails}
  showContent={expanded && hasDetails}
  lineClass={AGENT_EVENT_LINE_CLASS}
>
  {#snippet icon()}
    <Image size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.image} />
  {/snippet}
  {#snippet title()}<ToolCallTitle name={m.msg_image_generation()} />{/snippet}
  <div class="flex flex-col gap-2 pb-1">
    {#if item.revisedPrompt}
      <p class="chat-agent-event-text m-0 whitespace-pre-wrap wrap-anywhere leading-normal text-[color:var(--color-chat-event-detail)]">
        {item.revisedPrompt}
      </p>
    {/if}
    {#if preview.type === 'failed'}
      <ToolDetailCard>
        <ToolDetailBlock
          label={m.msg_image_preview_load_failed()}
          content={preview.message}
          tone="error"
        />
      </ToolDetailCard>
    {/if}
    {#if preview.type === 'ready'}
      <button
        class="block max-w-full self-start overflow-hidden rounded-xl text-left"
        onclick={openViewer}
        disabled={!ImageViewer}
        aria-label={m.msg_image_open_details()}
      >
        <img
          bind:this={thumbnail}
          src={preview.url}
          alt={m.msg_generated_image_alt()}
          class="block rounded-xl object-contain {AGENT_EVENT_IMAGE_PREVIEW_SIZE.write}"
          draggable="false"
          onerror={() => {
            preview = { type: 'failed', message: m.msg_image_preview_load_failed() };
          }}
        />
      </button>
    {:else if preview.type === 'loading'}
      <div class="flex items-center gap-2 text-xs text-text-muted" role="status">
        <RunningIcon size={14} />
        <span>{m.msg_image_preview_loading()}</span>
      </div>
    {/if}
  </div>
</AgentEventRow>

{#if preview.type === 'ready' && ImageViewer}
  <ImageViewer src={preview.url} {description}
    presentation={{ type: 'fullscreen', open: viewerOpen, thumbnail, onClose: closeViewer }} />
{/if}

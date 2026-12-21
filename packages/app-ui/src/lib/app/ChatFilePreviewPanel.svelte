<script lang="ts">
  import type { PreviewContribution } from '@ririv/app-plugin-runtime';
  import PluginRenderer from '@ririv/app-plugin-runtime/src/svelte/PluginRenderer.svelte';
  import { DownloadProgress, IconButton } from '@ririv/shared-kit-svelte';
  import RightPanelSurface from './RightPanelSurface.svelte';
  import { X } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { ChatFilePreviewError, ChatFilePreviewState } from './chatFilePreview.svelte';

  let { state, layout, preview, onClose }: {
    state: ChatFilePreviewState;
    layout: 'side' | 'fullscreen';
    preview: PreviewContribution | undefined;
    onClose: () => void;
  } = $props();

  const item = $derived(state.type === 'closed' ? null : state);
  const errors = {
    invalid: m.chat_file_preview_invalid,
    environment: m.chat_file_preview_environment,
    workspace: m.chat_file_preview_workspace,
    unavailable: m.chat_file_preview_unavailable,
    read: m.chat_file_preview_read_failed,
  } satisfies Record<ChatFilePreviewError, () => string>;
</script>

<RightPanelSurface {item} split={layout === 'side'} label={file => file.title || m.plugins_service_file_preview()} {onClose}>
  {#snippet children(file)}
    {@const title = file.title || m.plugins_service_file_preview()}
    <header class="flex min-h-11 shrink-0 items-center gap-2 border-b border-border-primary ps-3 pe-1">
      <p class="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary" title={title}>{title}</p>
      <IconButton title={m.common_close()} class="min-h-11 min-w-11" onclick={onClose}>
        <X size={18} aria-hidden="true" />
      </IconButton>
    </header>
    <div class="min-h-0 flex-1 overflow-hidden">
      {#if file.type === 'loading'}
        <p role="status" class="p-6 text-center text-sm text-text-muted">{m.chat_loading()}</p>
      {:else if file.type === 'downloading'}
        <DownloadProgress label={m.chat_file_preview_downloading()} progress={file.progress} />
      {:else if file.type === 'error'}
        <p role="alert" class="p-6 text-center text-sm text-text-secondary">{errors[file.reason]()}</p>
      {:else if file.type === 'ready'}
        {#if preview}
          <PluginRenderer renderer={preview.renderer} renderProps={file.request} className="h-full w-full" />
        {:else}
          <p role="alert" class="p-6 text-center text-sm text-text-secondary">{m.chat_file_preview_unavailable()}</p>
        {/if}
      {/if}
    </div>
  {/snippet}
</RightPanelSurface>

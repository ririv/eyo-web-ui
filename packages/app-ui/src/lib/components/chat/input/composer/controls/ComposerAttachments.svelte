<script lang="ts">
  import { FileText, X } from '@lucide/svelte';
  import { IconButton } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { DraftAttachment } from '../attachmentDraft';

  let { attachments, notice, onRemove, placement }: {
    attachments: readonly DraftAttachment[];
    notice?: string;
    onRemove: (id: string) => void;
    placement: 'standalone' | 'inside-surface';
  } = $props();
</script>

<!-- 表面已留 6px；补上 2px 刚好容下移除按钮的外伸点击区。下方由编辑区留白。 -->
<div class="flex flex-wrap items-center gap-2 {placement === 'standalone' ? 'pt-3 pb-2' : 'pt-0.5'}">
  {#each attachments as attachment (attachment.id)}
    <div class="relative me-2 min-w-0 rounded-control">
      {#if attachment.type === 'image'}
        <img src={attachment.url} alt={attachment.name} class="block size-16 rounded-[inherit] object-cover" />
      {:else}
        <span class="flex h-10 max-w-56 items-center gap-2 rounded-[inherit] bg-surface-active px-3 text-sm">
          <FileText size={16} class="shrink-0" aria-hidden="true" />
          <span class="min-w-0">
            <span class="block truncate" title={attachment.name} dir="auto">{attachment.name}</span>
            {#if attachment.cloud}
              {@const cloud = attachment.cloud}
              <span class="block truncate text-xs text-text-secondary">
                {#if cloud.status === 'downloading'}
                  {cloud.percent === undefined
                    ? m.input_file_cloud_downloading()
                    : m.input_file_cloud_progress({ percent: Math.floor(cloud.percent) })}
                {:else if cloud.status === 'failed'}
                  {cloud.reason === 'offline' ? m.input_file_cloud_offline() : m.input_file_cloud_failed()}
                {:else if cloud.status === 'unknown'}
                  {m.input_file_cloud_status_unavailable()}
                {:else}
                  {m.input_file_cloud_ready()}
                {/if}
              </span>
            {/if}
          </span>
        </span>
      {/if}
      <IconButton
        title={attachment.type === 'image' ? m.input_remove_photo() : m.input_remove_file()}
        size="md"
        class="absolute -end-2 -top-2 z-10 rounded-full! hover:bg-transparent!"
        onclick={() => onRemove(attachment.id)}
      >
        <span class="pointer-events-none grid size-4.5 place-items-center rounded-full bg-text-primary text-bg-primary">
          <X size={11} aria-hidden="true" />
        </span>
      </IconButton>
    </div>
  {/each}
  {#if notice}
    <span role="status" class="text-xs text-text-secondary">{notice}</span>
  {/if}
</div>

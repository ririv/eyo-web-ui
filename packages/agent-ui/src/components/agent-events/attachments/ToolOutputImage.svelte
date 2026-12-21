<script lang="ts">
  import * as m from '../../../paraglide/messages.js';
  import { AGENT_EVENT_IMAGE_PREVIEW_SIZE } from '../styles.js';
  import PreviewableImage from '../../ui/PreviewableImage.svelte';

  let { src }: { src: string } = $props();
  let failed = $state(false);
</script>

{#if failed}
  <p class="chat-caption-text text-text-muted" role="status">{m.msg_image_preview_load_failed()}</p>
{:else}
  <!-- 宽度上限由裁圆角的按钮负责，避免图片变窄后右边缘落在圆角之外。 -->
  <PreviewableImage {src} loading="lazy"
    frameClass="block overflow-hidden {AGENT_EVENT_IMAGE_PREVIEW_SIZE.read.frame}"
    imageClass="block object-contain {AGENT_EVENT_IMAGE_PREVIEW_SIZE.read.image}"
    onerror={() => (failed = true)} />
{/if}

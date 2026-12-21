<script lang="ts">
  import { useImagePreview } from '../../host.js';
  import * as m from '../../paraglide/messages.js';

  let { src, alt = '', title, frameClass, imageClass,
    loading, onerror }: {
    src: string;
    alt?: string;
    title?: string;
    frameClass?: string;
    imageClass?: string;
    loading?: 'lazy' | 'eager';
    onerror?: () => void;
  } = $props();

  const readImagePreview = useImagePreview();
  const ImageViewer = $derived(readImagePreview());
  let viewing = $state(false);
  let failed = $state(false);
  let thumbnail = $state<HTMLImageElement>();

  $effect(() => {
    if (!ImageViewer) viewing = false;
  });

  function imageFailed() {
    failed = true;
    viewing = false;
    onerror?.();
  }
</script>

{#snippet image()}
  <img bind:this={thumbnail} {src} {alt} {title} class={['rounded-lg', imageClass]} {loading}
    decoding="async" draggable="false" onerror={imageFailed} />
{/snippet}

{#if ImageViewer && !failed}
  <button type="button" class={`cursor-zoom-in rounded-lg border-0 bg-transparent p-0 ${frameClass ?? 'inline-block max-w-full align-middle'}`}
    aria-label={alt || m.msg_image_view()} aria-haspopup="dialog" onclick={() => (viewing = true)}>
    {@render image()}
  </button>
  <ImageViewer {src} {alt}
    presentation={{ type: 'fullscreen', open: viewing, thumbnail, onClose: () => (viewing = false) }} />
{:else if frameClass}
  <span class={['rounded-lg', frameClass]}>{@render image()}</span>
{:else}
  {@render image()}
{/if}

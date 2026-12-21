<script lang="ts">
  import { ImagePlus, ImageOff, LoaderCircle } from '@lucide/svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { loadAppPluginImage, type AppPluginImageSource } from '@ririv/app-plugin-runtime';
  import * as m from '$lib/paraglide/messages.js';

  let {
    source,
    disabled,
    onChoose,
  }: {
    source: AppPluginImageSource;
    disabled: boolean;
    onChoose: () => void;
  } = $props();
  type Preview =
    | { type: 'empty' }
    | { type: 'loading' }
    | { type: 'image'; url: string }
    | { type: 'error' };
  let preview = $state<Preview>({ type: 'empty' });

  $effect(() => {
    const current = source;
    let disposed = false;
    let objectUrl: string | undefined;
    if (current.type === 'none') preview = { type: 'empty' };
    else if (current.type === 'url') preview = { type: 'image', url: current.url };
    else {
      preview = { type: 'loading' };
      void loadAppPluginImage(current.assetId)
        .then((image) => {
          if (disposed) return;
          objectUrl = URL.createObjectURL(image);
          preview = { type: 'image', url: objectUrl };
        })
        .catch((error) => {
          if (disposed) return;
          console.error('读取插件图片预览失败', safeErrorKind(error));
          preview = { type: 'error' };
        });
    }
    // 配置预览独立持有临时地址，关闭配置页不影响已启用的背景。
    return () => {
      disposed = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  });
</script>

<button
  type="button"
  class="group relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-card border border-border-subtle bg-surface-muted text-text-muted transition-colors hover:border-border-strong focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:cursor-wait"
  class:border-dashed={preview.type === 'empty'}
  {disabled}
  aria-label={m.plugin_image_choose_file()}
  onclick={onChoose}
>
  {#if preview.type === 'image'}
    <img
      src={preview.url}
      alt=""
      referrerpolicy="no-referrer"
      draggable="false"
      class="absolute inset-0 h-full w-full object-cover"
      onerror={() => (preview = { type: 'error' })}
    />
    <span
      class="absolute right-3 bottom-3 rounded-control bg-surface-base/90 px-3 py-1.5 text-xs text-text-primary shadow-sm"
      >{m.plugin_image_replace()}</span
    >
  {:else}
    <span class="flex flex-col items-center gap-3 p-6">
      <span
        class="flex size-12 items-center justify-center rounded-card bg-surface-base text-text-secondary"
      >
        {#if preview.type === 'loading'}<LoaderCircle size={23} class="animate-spin" />
        {:else if preview.type === 'error'}<ImageOff size={23} />
        {:else}<ImagePlus size={23} />{/if}
      </span>
      <span class="text-sm font-medium text-text-secondary"
        >{preview.type === 'error'
          ? m.plugin_image_preview_failed()
          : preview.type === 'loading'
            ? m.plugin_image_preview_loading()
            : m.plugin_image_pick_title()}</span
      >
      {#if preview.type === 'empty'}<span class="text-xs">{m.plugin_image_pick_hint()}</span>{/if}
    </span>
  {/if}
</button>

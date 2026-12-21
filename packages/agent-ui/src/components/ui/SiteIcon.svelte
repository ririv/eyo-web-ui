<script lang="ts">
  import { ExternalLink } from '@lucide/svelte';
  import { useAgentUiHost, type SiteIcon } from '../../host.js';
  import { observeSiteIcon } from './siteIconVisibility.js';

  let props: { url: string } & (
    | { presentation: 'search-result'; expanded: boolean }
    | { presentation: 'inline-link' }
  ) = $props();
  const { loadSiteIcon } = useAgentUiHost();
  const page = $derived.by(() => {
    try {
      return new URL(props.url);
    } catch {
      return null;
    }
  });
  const webLink = $derived(page?.protocol === 'https:' || page?.protocol === 'http:');
  const inline = $derived(props.presentation === 'inline-link');
  const origin = $derived(page?.protocol === 'https:' && !page.port && !page.username && !page.password
    ? page.origin : null);
  let iconElement = $state<HTMLSpanElement>();
  let visible = $state(false);
  const shouldRequest = $derived(props.presentation === 'search-result' ? props.expanded : visible);
  let icon = $state<{ origin: string; result: SiteIcon } | null>(null);
  let loadedDataUrl = $state<string | null>(null);
  const dataUrl = $derived(
    icon?.origin === origin && icon.result.status === 'available' ? icon.result.dataUrl : null,
  );
  const imageReady = $derived(dataUrl !== null && loadedDataUrl === dataUrl);

  $effect(() => {
    if (!inline || !iconElement || !origin || !loadSiteIcon || typeof IntersectionObserver === 'undefined') return;
    return observeSiteIcon(iconElement, () => { visible = true; }).destroy;
  });

  $effect(() => {
    if (!shouldRequest || !origin || !loadSiteIcon) return;
    const requestedOrigin = origin;
    let disposed = false;
    void loadSiteIcon(requestedOrigin).then(
      (result) => { if (!disposed) icon = { origin: requestedOrigin, result }; },
      () => { if (!disposed) icon = { origin: requestedOrigin, result: { status: 'unavailable' } }; },
    );
    return () => {
      disposed = true;
    };
  });

  function onDecodeError() {
    loadedDataUrl = null;
    if (origin) icon = { origin, result: { status: 'unavailable' } };
  }
</script>

{#if !inline || webLink}
  <!-- 同一图标槽先显示外链标记，图片加载完成后原位替换，不改变链接尺寸。 -->
  <span
    bind:this={iconElement}
    class={inline ? 'inline-site-icon not-prose' : 'relative block size-3.5 shrink-0'}
    aria-hidden="true"
  >
    {#if dataUrl}
      {#key dataUrl}
        <img
          class="site-icon-image"
          class:invisible={!imageReady}
          width="14"
          height="14"
          alt=""
          src={dataUrl}
          onload={(event) => { loadedDataUrl = event.currentTarget.getAttribute('src'); }}
          onerror={onDecodeError}
        />
      {/key}
    {/if}
    {#if !imageReady}
      <ExternalLink size="100%" class="block text-text-tertiary" />
    {/if}
  </span>
{/if}

<style>
  .inline-site-icon {
    position: relative;
    display: inline-block;
    inline-size: 0.875em;
    block-size: 0.875em;
    margin-inline-end: 0.25em;
    vertical-align: -0.075em;
  }

  .site-icon-image {
    position: absolute;
    inset: 0;
    display: block;
    inline-size: 100%;
    block-size: 100%;
    border-radius: 0.15em;
    object-fit: contain;
  }
</style>

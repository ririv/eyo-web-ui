<script lang="ts">
  import { onMount } from 'svelte';
  import * as m from '../paraglide/messages.js';
  import {
    createPreviewNavigationScript,
    escapeHtmlAttribute,
    getPreviewOrigin,
    IFRAME_PREVIEW_NAVIGATE_MESSAGE,
  } from './iframePreviewNavigation';

  let {
    content,
    baseUrl,
    onNavigate,
  }: {
    content: string;
    baseUrl: string;
    onNavigate?: (href: string) => void;
  } = $props();

  const previewHtml = $derived(renderHtmlPreview(content, baseUrl));
  let frame = $state<HTMLIFrameElement>();

  onMount(() => {
    function handleMessage(event: MessageEvent) {
      if (event.source !== frame?.contentWindow) return;

      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type !== IFRAME_PREVIEW_NAVIGATE_MESSAGE || typeof data.href !== 'string') return;
      onNavigate?.(data.href);
    }

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  });

  function renderHtmlPreview(html: string, previewBaseUrl: string): string {
    const baseTag = `<base href="${escapeHtmlAttribute(previewBaseUrl)}" />`;
    const scriptTag = createPreviewNavigationScript(previewBaseUrl);

    return ensureDocumentShape(html, baseTag, scriptTag);
  }

  function ensureDocumentShape(html: string, baseTag: string, scriptTag: string): string {
    if (/<head\b[^>]*>/i.test(html)) {
      const withBase = html.replace(/<head\b([^>]*)>/i, `<head$1>${baseTag}`);
      if (/<\/body>/i.test(withBase)) {
        return withBase.replace(/<\/body>/i, `${scriptTag}</body>`);
      }
      return `${withBase}${scriptTag}`;
    }

    if (/<html\b[^>]*>/i.test(html)) {
      const withHead = html.replace(/<html\b([^>]*)>/i, `<html$1><head>${baseTag}</head>`);
      if (/<\/body>/i.test(withHead)) {
        return withHead.replace(/<\/body>/i, `${scriptTag}</body>`);
      }
      return `${withHead}${scriptTag}`;
    }

    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    ${baseTag}
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body>${html}${scriptTag}</body>
</html>`;
  }
</script>

<iframe
  bind:this={frame}
  title={m.git_html_preview()}
  srcdoc={previewHtml}
  sandbox="allow-scripts"
  class="h-full w-full border-none bg-white"
></iframe>

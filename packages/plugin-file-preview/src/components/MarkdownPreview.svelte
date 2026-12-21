<script lang="ts">
  import { onMount } from 'svelte';
  import { marked } from 'marked';
  import {
    createPreviewNavigationScript,
    escapeHtmlAttribute,
    getPreviewOrigin,
    IFRAME_PREVIEW_NAVIGATE_MESSAGE,
  } from './iframePreviewNavigation';
  import * as m from '../paraglide/messages.js';

  type MarkdownPreviewPalette = {
    scheme: 'light' | 'dark';
    background: string;
    text: string;
    codeBackground: string;
    link: string;
    quoteBorder: string;
    quoteText: string;
    tableBorder: string;
  };

  const LIGHT_PALETTE: MarkdownPreviewPalette = {
    scheme: 'light',
    background: '#f7f3ea',
    text: '#1d1b16',
    codeBackground: '#efe7d6',
    link: '#0057b8',
    quoteBorder: '#d1b06b',
    quoteText: '#5c5242',
    tableBorder: '#d9cfbc',
  };

  const DARK_PALETTE: MarkdownPreviewPalette = {
    scheme: 'dark',
    background: '#1c1c1f',
    text: '#e6e1d6',
    codeBackground: '#2a2a2e',
    link: '#7cb4ff',
    quoteBorder: '#8c7442',
    quoteText: '#b8ae9c',
    tableBorder: '#3b3b40',
  };

  let {
    content,
    baseUrl,
    onNavigate,
  }: {
    content: string;
    baseUrl: string;
    onNavigate?: (href: string) => void;
  } = $props();

  // iframe 文档拿不到宿主根节点的 .dark 类，需要由外层同步配色方案。
  let dark = $state(isDocumentDark());
  const palette = $derived(dark ? DARK_PALETTE : LIGHT_PALETTE);
  const previewHtml = $derived(renderMarkdownPreview(content, baseUrl, palette));
  let frame = $state<HTMLIFrameElement>();

  function isDocumentDark() {
    return document.documentElement.classList.contains('dark');
  }

  onMount(() => {
    const schemeObserver = new MutationObserver(() => (dark = isDocumentDark()));
    schemeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    function handleMessage(event: MessageEvent) {
      if (event.source !== frame?.contentWindow) return;

      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type !== IFRAME_PREVIEW_NAVIGATE_MESSAGE || typeof data.href !== 'string') return;
      onNavigate?.(data.href);
    }

    window.addEventListener('message', handleMessage);
    return () => {
      schemeObserver.disconnect();
      window.removeEventListener('message', handleMessage);
    };
  });

  function renderMarkdownPreview(
    markdown: string,
    previewBaseUrl: string,
    colors: MarkdownPreviewPalette,
  ): string {
    const rendered = marked.parse(markdown) as string;
    const scriptTag = createPreviewNavigationScript(previewBaseUrl);
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <base href="${escapeHtmlAttribute(previewBaseUrl)}" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      :root {
        color-scheme: ${colors.scheme};
        font-family: "IBM Plex Sans", "Noto Sans SC", sans-serif;
        line-height: 1.65;
      }
      html, body {
        margin: 0;
        padding: 0;
        background: ${colors.background};
        color: ${colors.text};
      }
      body {
        padding: 24px;
      }
      img, video, iframe {
        max-width: 100%;
      }
      pre {
        overflow-x: auto;
        padding: 8px 12px;
        border-radius: 12px;
        background: ${colors.codeBackground};
      }
      code {
        font-family: "IBM Plex Mono", monospace;
      }
      a {
        color: ${colors.link};
      }
      blockquote {
        margin: 0;
        padding-left: 16px;
        border-left: 3px solid ${colors.quoteBorder};
        color: ${colors.quoteText};
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      th, td {
        padding: 8px 10px;
        border: 1px solid ${colors.tableBorder};
      }
    </style>
  </head>
  <body>${rendered}${scriptTag}</body>
</html>`;
  }
</script>

<iframe
  bind:this={frame}
  title={m.git_markdown_preview()}
  srcdoc={previewHtml}
  sandbox="allow-scripts"
  class="h-full w-full border-none"
  style:background-color={palette.background}
></iframe>

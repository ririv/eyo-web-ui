<script lang="ts">
  import { onMount } from 'svelte';
  import { buildHtmlPreviewEnvelope, type HtmlPreviewRuntime } from '@ririv/shared-kit';

  let {
    content,
    title,
    runtime,
    onIssue,
  }: {
    content: string;
    title: string;
    runtime?: HtmlPreviewRuntime;
    onIssue?: (kind: 'blocked' | 'runtime' | 'unsupported') => void;
  } = $props();
  let frame: HTMLIFrameElement;
  let height = $state(0);
  const srcdoc = $derived(buildHtmlPreviewEnvelope(content, runtime));
  $effect(() => {
    void srcdoc;
    height = 0;
  });
  onMount(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      if (event.data?.type === 'html-preview:resize') {
        if (Number.isSafeInteger(event.data.height) && event.data.height >= 0)
          height = event.data.height;
        return;
      }
      if (event.data?.type !== 'html-preview:issue') return;
      const kind = event.data.kind;
      if (kind === 'blocked' || kind === 'runtime' || kind === 'unsupported') onIssue?.(kind);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  });
</script>

<iframe
  bind:this={frame}
  {title}
  {srcdoc}
  sandbox="allow-scripts"
  referrerpolicy="no-referrer"
  allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
  class="block w-full border-0"
  style:height={`${height}px`}
></iframe>

<script lang="ts">
  import { Button, HtmlSandbox } from '@ririv/shared-kit-svelte';
  import { createVisualizeRuntime } from '@ririv/shared-kit';
  import { useAgentUiHost } from '../../host.js';
  import type { VisualizeMarker } from '../../markdown/visualizeMarker.js';
  import * as m from '../../paraglide/messages.js';

  let { preview }: { preview: Extract<VisualizeMarker, { type: 'file' }> } = $props();
  const path = $derived(preview.path);
  const title = $derived(preview.title ?? m.interactive_preview_title());
  const read = useAgentUiHost().readInteractivePreview;
  type PreviewState = { type: 'loading' } | { type: 'failed' } | { type: 'ready'; content: string };
  let previewState = $state<PreviewState>({ type: 'loading' });
  let issues = $state<string[]>([]);
  let retry = $state(0);
  const runtime = $derived(createVisualizeRuntime());

  $effect(() => {
    void retry;
    const request = new AbortController();
    issues = [];
    previewState = { type: 'loading' };
    void load(path, request);
    return () => request.abort();
  });

  async function load(sourcePath: string, request: AbortController) {
    try {
      if (!read) throw new Error('Interactive preview reader unavailable');
      const content = await read(sourcePath, request.signal);
      if (!request.signal.aborted) previewState = { type: 'ready', content };
    } catch {
      if (!request.signal.aborted) previewState = { type: 'failed' };
    }
  }
  function report(kind: string) {
    if (!issues.includes(kind)) issues = [...issues, kind];
  }
</script>

<section class="not-prose min-w-0" aria-label={title} data-interactive-preview-mode={preview.mode}>
  {#if previewState.type === 'loading'}
    <p role="status" class="py-2 text-sm">{m.interactive_preview_loading()}</p>
  {:else if previewState.type === 'failed'}
    <p role="alert" class="py-2 text-sm">{m.interactive_preview_failed()}</p>
    <Button variant="subtle" size="sm" onclick={() => retry++}>
      <span>{m.interactive_preview_retry()}</span>
    </Button>
  {:else if previewState.type === 'ready'}
    {#if issues.length}
      <p role="status" class="py-2 text-sm text-text-secondary">
        {m.interactive_preview_limited()}
      </p>
    {/if}
    <HtmlSandbox
      content={previewState.content}
      {title}
      {runtime}
      onIssue={report}
    />
  {/if}
</section>

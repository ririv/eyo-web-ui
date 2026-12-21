<script lang="ts">
  import { onDestroy } from 'svelte';
  import { MarkdownContent } from '@ririv/agent-ui';
  import { MarkdownStreamPresenter, type MarkdownBlock } from '@ririv/agent-ui';

  let { content, documentKey }: { content: string; documentKey: string } = $props();
  let blocks = $state<MarkdownBlock[]>([]);

  const presenter = new MarkdownStreamPresenter((output) => {
    blocks = output.blocks;
  });

  $effect(() => {
    presenter.update({ itemKey: documentKey, content, streaming: false });
  });

  onDestroy(() => presenter.dispose());
</script>

<MarkdownContent {blocks} class="skill-document" />

<style>
  :global(.skill-document) {
    color: var(--color-text-secondary);
    font-size: 0.875rem;
    line-height: 1.65;
  }

  :global(.skill-document h1),
  :global(.skill-document h2),
  :global(.skill-document h3),
  :global(.skill-document h4),
  :global(.skill-document h5),
  :global(.skill-document h6),
  :global(.skill-document strong) {
    color: var(--color-text-primary);
  }
</style>

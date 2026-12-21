<script lang="ts">
  import { draftFormulas, FormulaContent } from '@ririv/agent-ui';
  import { Popover } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';

  let { markdown }: { markdown: string } = $props();
  const formula = $derived(draftFormulas(markdown)[0]);
</script>

<Popover isOpen={!!formula} side="top" align="start" fitScrollArea class="w-full">
  <section aria-label={m.input_formula_preview()} data-composer-formula-preview
    onpointerdown={(event) => event.preventDefault()}
    class="min-w-0 overflow-y-auto overscroll-contain px-4 py-2 text-composer-text">
    {#if formula}
      <div class="my-1 text-left">
        <FormulaContent {formula} presentation="preview" />
      </div>
    {/if}
  </section>
</Popover>

<style>
  section {
    max-height: min(10rem, var(--popover-available-height, 10rem));
  }
  section :global(.katex-error) {
    color: inherit !important;
  }
  section :global(.katex-display) {
    margin: 0;
  }
  section :global(.katex-display > .katex) {
    text-align: start;
  }
</style>

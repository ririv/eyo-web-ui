<script lang="ts">
  import { onMount } from 'svelte';
  import {
    codeLanguageHintFromFileName,
    highlightCode,
    subscribeCodeHighlightLanguages,
  } from '@ririv/shared-kit';

  let {
    code = '',
    fileName = '',
  }: {
    code: string;
    fileName: string;
  } = $props();

  let lines = $derived(code.split('\n'));

  let languageRevision = $state(0);

  onMount(() =>
    subscribeCodeHighlightLanguages(() => {
      languageRevision += 1;
    }),
  );

  const highlightedCode = $derived.by(() => {
    void languageRevision;
    return highlightCode(code, codeLanguageHintFromFileName(fileName));
  });
</script>

<div
  class="code-preview-container h-full scrollbar-gutter-stable overflow-auto bg-bg-primary font-mono text-[12px] leading-6"
>
  <div class="flex min-w-full">
    <!-- Line Numbers: Sticky horizontally -->
    <div
      class="line-numbers sticky left-0 z-10 min-w-[3rem] shrink-0 border-r border-border-primary bg-bg-secondary px-2 py-1 text-right text-text-muted select-none"
    >
      {#each lines as _, i (i)}
        <div class="h-6">{i + 1}</div>
      {/each}
    </div>

    <!-- Highlighted Content -->
    <div class="code-content min-w-0 flex-1 px-3 py-1">
      <pre
        class="overflow-visible !bg-transparent !p-0 {highlightedCode.type === 'highlighted'
          ? 'hljs'
          : ''}">{#if highlightedCode.type === 'highlighted'}{@html highlightedCode.html}{:else}{highlightedCode.code}{/if}</pre>
    </div>
  </div>
</div>

<style>
  .code-preview-container {
    tab-size: 2;
  }

  pre {
    white-space: pre;
    margin: 0;
    font-family: inherit;
    line-height: inherit;
  }
</style>

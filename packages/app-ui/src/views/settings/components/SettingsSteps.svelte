<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    steps,
    spacing = 'compact',
  }: {
    /** 按顺序排列的引导步骤，例如去系统设置开启某项能力。 */
    steps: readonly (string | Snippet)[];
    spacing?: 'compact' | 'roomy';
  } = $props();
</script>

<!-- 编号放在文字列外，长步骤换行后和首行正文对齐。 -->
<ol class="list-outside list-decimal ps-5 text-xs leading-relaxed text-text-muted {spacing === 'roomy' ? 'space-y-3' : 'space-y-1'}">
  {#each steps as step (step)}
    <li>
      {#if typeof step === 'string'}
        {step}
      {:else}
        {@render step()}
      {/if}
    </li>
  {/each}
</ol>

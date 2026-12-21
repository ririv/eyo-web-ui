<script lang="ts">
  import type { Snippet } from 'svelte';

  let { class: className, children }: {
    class?: string;
    children: Snippet;
  } = $props();
</script>

<section class={['relative isolate z-[1] flex h-full min-w-0 flex-1', className]}>
  {@render children()}
</section>

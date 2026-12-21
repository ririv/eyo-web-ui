<script lang="ts">
  import { Loader } from '@lucide/svelte';

  let {
    size = 14,
    class: className = '',
  }: {
    size?: number;
    class?: string;
  } = $props();
</script>

<Loader
  {size}
  aria-hidden="true"
  class="animate-spin text-text-muted {className}"
/>

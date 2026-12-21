<script lang="ts">
  import { Pin } from '@lucide/svelte';

  let { class: className = '', size }: { class?: string; size?: number | string } = $props();
</script>

<Pin {size} class="rotate-45 {className}" />

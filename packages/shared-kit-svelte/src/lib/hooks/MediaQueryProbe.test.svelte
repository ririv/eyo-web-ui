<script lang="ts">
  import { untrack } from 'svelte';
  import { useMediaQuery } from './useMediaQuery.svelte';

  let { query, onInitial }: { query: string; onInitial: (matches: boolean) => void } = $props();
  const media = useMediaQuery(untrack(() => query));
  untrack(() => onInitial(media.matches));
</script>

<span>{media.matches ? 'split' : 'stacked'}</span>

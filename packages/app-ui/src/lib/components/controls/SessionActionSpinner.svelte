<script lang="ts">
  import { LoaderCircle } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { SessionActionProgress } from '$lib/navigation/sessionActions';

  let { action }: { action: SessionActionProgress } = $props();
  const label = $derived(action === 'fork' ? m.session_fork_in_progress() : m.session_delete_in_progress());
</script>

<span role="status" title={label} class="inline-flex shrink-0 items-center text-text-muted">
  <LoaderCircle size={14} class="motion-safe:animate-spin" aria-hidden="true" />
  <span class="sr-only">{label}</span>
</span>

<script lang="ts">
  import { Lock } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
</script>

<p class="flex items-start justify-center gap-2 px-3 py-2 text-sm leading-5 text-text-secondary">
  <Lock size={14} class="mt-[3px] shrink-0 text-text-muted" aria-hidden="true" />
  <span class="min-w-0">{m.chat_subagent_read_only()}</span>
</p>

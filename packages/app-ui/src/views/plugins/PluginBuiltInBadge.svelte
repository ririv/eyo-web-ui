<script lang="ts">
  import { Badge, NEUTRAL_PILL_BADGE_CLASS } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
</script>

<Badge class={NEUTRAL_PILL_BADGE_CLASS}>
  {m.plugins_builtin_packages()}
</Badge>

<script lang="ts">
  import { AppTabs } from '@ririv/shared-kit-svelte';
  import * as m from '../../paraglide/messages.js';

  let { names, index, onChange }: {
    names: readonly string[];
    index: number;
    onChange: (index: number) => void;
  } = $props();
  const options = $derived(names.map((label, index) => ({ label, value: String(index) })));
</script>

<AppTabs
  {options}
  value={String(index)}
  onChange={(value) => {
    const next = Number(value);
    if (next !== index) onChange(next);
  }}
  ariaLabel={m.office_preview_sheet()}
  class="scrollbar-hide min-w-0 shrink-0 border-b border-border-primary px-2.5 py-1"
  tabClass="min-h-8 min-w-10 justify-center rounded-control px-2 text-sm font-medium pointer-coarse:min-h-10"
  indicatorClass="rounded-control pointer-coarse:my-1"
/>

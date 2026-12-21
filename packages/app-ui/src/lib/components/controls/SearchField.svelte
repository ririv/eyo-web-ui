<script lang="ts">
  import { Search } from '@lucide/svelte';

  let {
    placeholder,
    type = 'text',
    size = 'default',
    value = $bindable(''),
  }: {
    placeholder: string;
    type?: 'text' | 'search';
    size?: 'default' | 'list-row';
    value?: string;
  } = $props();
</script>

<div class="group relative rounded-full bg-surface-active backdrop-blur-md focus-within:ring-1 focus-within:ring-accent/50">
  <Search
    size={14}
    aria-hidden="true"
    class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted transition-colors group-focus-within:text-text-primary"
  />
  <input
    {type}
    aria-label={placeholder}
    {placeholder}
    bind:value
    class="w-full rounded-full border-0 bg-transparent pr-4 pl-9 text-base leading-5 text-input-text outline-none placeholder:text-input-placeholder md:text-sm pointer-coarse:text-base {size === 'list-row'
      ? 'min-h-[var(--app-list-row-height)] py-[var(--app-list-row-padding)]'
      : 'py-2.5'}"
  />
</div>

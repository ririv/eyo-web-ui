<script lang="ts">
  let {
    width,
    offset,
    class: className = '',
  }: { width: string; offset: string; class?: string } = $props();
</script>

<span
  aria-hidden="true"
  data-selection-indicator
  class="pointer-events-none absolute inset-y-0 left-0 bg-surface-selected transition-[transform,width] duration-[var(--motion-normal)] ease-out motion-reduce:transition-none {className}"
  style:width
  style:transform="translateX({offset})"
></span>

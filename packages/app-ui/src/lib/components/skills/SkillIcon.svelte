<script lang="ts">
  type Size = 20 | 24 | 32;

  let {
    src = null,
    brandColor = null,
    label,
    size = 20,
    presentation = 'badge',
  }: {
    src?: string | null;
    brandColor?: string | null;
    label: string;
    size?: Size;
    presentation?: 'badge' | 'plain';
  } = $props();

  const sizeClass = $derived({ 20: 'size-5', 24: 'size-6', 32: 'size-8' }[size]);
  const badgeClass = $derived(size === 32 ? 'rounded-lg' : 'rounded-md');
  const textClass = $derived({ 20: 'text-[13px]', 24: 'text-[15px]', 32: 'text-[16px]' }[size]);
  const style = $derived(
    brandColor
      ? presentation === 'badge'
        ? `color: ${brandColor}; background-color: color-mix(in srgb, ${brandColor} 12%, transparent);`
        : `color: ${brandColor};`
      : undefined,
  );
</script>

<span
  class="{sizeClass} flex shrink-0 items-center justify-center text-text-tertiary {presentation === 'badge'
    ? `${badgeClass} overflow-hidden bg-surface-selected`
    : ''}"
  {style}
  aria-label={label}
>
  {#if src}
    <img {src} alt="" class="size-full {presentation === 'badge' ? 'object-cover' : 'object-contain'}" draggable="false" />
  {:else}
    <span class="{textClass} leading-none">$</span>
  {/if}
</span>

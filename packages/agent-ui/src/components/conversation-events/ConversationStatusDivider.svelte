<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ShimmerSurface } from '@ririv/shared-kit-svelte';

  let {
    label,
    icon,
    animated = false,
    decorationColor = 'currentColor',
  }: { label: string; icon?: Snippet; animated?: boolean; decorationColor?: string } = $props();
</script>

<div
  class="flex min-h-[var(--chat-agent-event-line-height)] w-full items-center justify-center gap-2 text-xs text-text-tertiary"
  role="status"
  aria-live="polite"
  style:--notice-decoration-color={decorationColor}
>
  <span class="separator h-px w-10 shrink-0" aria-hidden="true"></span>
  {#snippet content()}
    <span class="flex min-w-0 items-center gap-1.5">
      {#if icon}
        <span class="notice-icon flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
          {@render icon()}
        </span>
      {/if}
      <span class="min-w-0 break-words">{label}</span>
    </span>
  {/snippet}
  {#if animated}
    <ShimmerSurface>{@render content()}</ShimmerSurface>
  {:else}
    {@render content()}
  {/if}
  <span class="separator separator-end h-px w-10 shrink-0" aria-hidden="true"></span>
</div>

<style>
  .separator {
    background-image: linear-gradient(to right, transparent, color-mix(in srgb, var(--notice-decoration-color) 35%, transparent));
  }
  .separator-end {
    transform: scaleX(-1);
  }
  .notice-icon {
    /* 装饰图标不是预览入口；不让 iOS WebKit 长按放大，正文图片不受影响。 */
    pointer-events: none;
    -webkit-touch-callout: none;
    color: color-mix(in srgb, var(--notice-decoration-color) 75%, transparent);
  }
</style>

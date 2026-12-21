<script lang="ts">
  import type { Snippet } from 'svelte';

  type SurfaceTone = 'base' | 'muted' | 'raised' | 'glass' | 'translucent' | 'input';
  type SurfaceRadius = 'none' | 'control' | 'row' | 'card' | 'popover' | 'composer' | 'full';
  type SurfacePadding = 'none' | 'xs' | 'sm' | 'md' | 'lg';
  type SurfaceShadow = 'none' | 'control' | 'popover' | 'sheet';

  let {
    tone = 'base',
    radius = 'card',
    padding = 'none',
    shadow = 'none',
    border = true,
    interactive = false,
    class: className = '',
    children,
  }: {
    tone?: SurfaceTone;
    radius?: SurfaceRadius;
    padding?: SurfacePadding;
    shadow?: SurfaceShadow;
    border?: boolean;
    interactive?: boolean;
    class?: string;
    children?: Snippet;
  } = $props();

  const toneClasses: Record<SurfaceTone, string> = {
    base: 'bg-surface-base',
    muted: 'bg-surface-muted',
    raised: 'bg-surface-raised backdrop-blur-xl',
    glass: 'bg-surface-glass backdrop-blur-[24px] backdrop-saturate-150',
    translucent: 'bg-surface-translucent',
    input: 'bg-surface-input backdrop-blur-xl',
  };

  const radiusClasses: Record<SurfaceRadius, string> = {
    none: 'rounded-none',
    control: 'rounded-control',
    row: 'rounded-list-row',
    card: 'rounded-card',
    popover: 'rounded-popover',
    composer: 'rounded-composer',
    full: 'rounded-full',
  };

  const paddingClasses: Record<SurfacePadding, string> = {
    none: '',
    xs: 'p-1',
    sm: 'p-2',
    md: 'p-3',
    lg: 'p-4',
  };

  const shadowClasses: Record<SurfaceShadow, string> = {
    none: '',
    control: 'shadow-app-control',
    popover: 'shadow-app-popover',
    sheet: 'shadow-app-sheet',
  };
</script>

<div
  class="{toneClasses[tone]} {radiusClasses[radius]} {paddingClasses[padding]} {shadowClasses[
    shadow
  ]} {border ? 'border border-border-subtle' : ''} {interactive
    ? 'transition-colors duration-[var(--motion-fast)] hover:bg-surface-hover'
    : ''} {className}"
>
  {@render children?.()}
</div>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { ClassValue } from 'svelte/elements';

  type Variant = 'default' | 'success' | 'warning' | 'danger' | 'info';

  interface Props {
    variant?: Variant;
    /** 自定义外观与尺寸；省略时使用现有预设。 */
    class?: ClassValue;
    'aria-hidden'?: boolean;
    children?: Snippet;
  }

  let {
    variant = 'default',
    class: className,
    'aria-hidden': ariaHidden,
    children,
  }: Props = $props();

  const variants = {
    default: 'bg-surface-selected text-text-secondary',
    success: 'bg-success/10 text-success',
    warning: 'bg-warning/10 text-warning',
    danger: 'bg-danger/10 text-danger',
    info: 'bg-info/10 text-info',
  };
</script>

<span
  class={[
    'inline-flex items-center justify-center',
    className ?? ['rounded px-2 py-0.5 text-xs font-medium', variants[variant]],
  ]}
  aria-hidden={ariaHidden}
>
  {@render children?.()}
</span>

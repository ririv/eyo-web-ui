<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Popover } from '@ririv/shared-kit-svelte';

  let {
    isOpen,
    triggerElement,
    onClose,
    side = 'bottom',
    align = 'start',
    class: className = '',
    children,
  }: {
    isOpen: boolean;
    triggerElement: HTMLElement | undefined;
    onClose: () => void;
    side?: 'top' | 'right' | 'bottom' | 'left';
    align?: 'start' | 'center' | 'end';
    class?: string;
    children: Snippet;
  } = $props();
</script>

<Popover
  {isOpen}
  {side}
  {align}
  radius="menu"
  exclude={[triggerElement]}
  portalAnchor={triggerElement}
  {onClose}
  class={className}
>
  {@render children()}
</Popover>

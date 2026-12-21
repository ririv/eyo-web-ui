<script lang="ts">
  import type { Snippet } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { POPOVER_GLASS_SURFACE_CLASS, modalFocus, portal } from '@ririv/shared-kit';

  /**
   * 居中模态浮层的统一外壳：遮罩、层级、焦点隔离、毛玻璃表面和进出动效。
   * 尺寸和内部布局由使用方通过 `panelClass` 显式给出。
   */
  let {
    onClose,
    onEscape,
    closeLabel,
    level = 'dialog',
    layout = 'centered',
    frameClass = '',
    panelClass = '',
    ariaLabel,
    ariaLabelledby,
    ariaDescribedby,
    portalTarget,
    onAfterClose,
    children,
  }: {
    onClose: () => void;
    onEscape?: () => void;
    closeLabel: string;
    /** window 用于设置这类窗口级面板，dialog 用于可叠在窗口之上的对话框。 */
    level?: 'window' | 'dialog';
    layout?: 'centered' | 'fullscreen';
    frameClass?: string;
    panelClass?: string;
    ariaLabel?: string;
    ariaLabelledby?: string;
    ariaDescribedby?: string;
    portalTarget?: HTMLElement | string;
    onAfterClose?: () => void;
    children: Snippet;
  } = $props();

  const LEVEL_CLASS = { window: 'z-[80]', dialog: 'z-[100]' } as const;
  let duration = $derived(prefersReducedMotion.current ? 0 : 160);
  const fullscreen = $derived(layout === 'fullscreen');

  function mountPortal(node: HTMLElement, target: HTMLElement | string | undefined) {
    if (target !== undefined) return portal(node, target);
  }
</script>

<div
  use:mountPortal={portalTarget}
  use:modalFocus={() => (onEscape ?? onClose)()}
  class="fixed inset-0 {LEVEL_CLASS[level]} flex items-center justify-center {fullscreen
    ? ''
    : 'p-5'} {frameClass}"
>
  {#if !fullscreen}
    <button
      type="button"
      tabindex="-1"
      aria-label={closeLabel}
      onclick={onClose}
      class="absolute inset-0 h-full w-full cursor-default border-none bg-black/40 backdrop-blur-[2px]"
      transition:fade={{ duration }}
    >
    </button>
  {/if}
  <div
    role="dialog"
    tabindex="-1"
    aria-modal="true"
    aria-label={ariaLabel}
    aria-labelledby={ariaLabelledby}
    aria-describedby={ariaDescribedby}
    class="relative min-w-0 overflow-hidden {fullscreen
      ? 'h-full w-full bg-surface-base'
      : `rounded-popover ${POPOVER_GLASS_SURFACE_CLASS}`} {panelClass}"
    transition:scale={{ start: fullscreen ? 1 : 0.97, opacity: 0, duration, easing: cubicOut }}
    onoutroend={onAfterClose}
  >
    {@render children()}
  </div>
</div>

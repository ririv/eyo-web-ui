<script lang="ts">
  import { type Snippet } from 'svelte';
  import {
    autoPosition,
    clickOutside,
    FROSTED_GLASS_EFFECT_CLASS,
    portal,
    registerPortal,
  } from '@ririv/shared-kit';

  interface Props {
    content?: string;
    className?: string;
    position?: 'top' | 'bottom' | 'right' | 'left';
    shape?: 'rounded' | 'pill';
    rightAligned?: boolean;
    children?: Snippet;
    popup?: Snippet; // New snippet prop for custom tooltip content
    anchored?: { anchor: HTMLElement; id: string; onDismiss: () => void };
  }

  let {
    content = '',
    className = '',
    position = 'top',
    shape = 'rounded',
    rightAligned = false,
    children,
    popup,
    anchored,
  }: Props = $props();

  function portalTooltip(node: HTMLElement) {
    const mounted = portal(node);
    const unregister = registerPortal(node);
    return {
      destroy() {
        unregister();
        mounted.destroy();
      },
    };
  }

  function onkeydown(event: KeyboardEvent) {
    if (anchored && event.key === 'Escape') {
      event.preventDefault();
      anchored.onDismiss();
    }
  }
</script>

<svelte:window onkeydown={anchored ? onkeydown : undefined} />

{#if anchored}
  <div
    id={anchored.id}
    role="tooltip"
    class="tooltip anchored {FROSTED_GLASS_EFFECT_CLASS} {position === 'bottom'
      ? 'bottom'
      : 'top'} {className}"
    class:pill={shape === 'pill'}
    use:portalTooltip
    use:autoPosition={{ triggerEl: anchored.anchor, fixed: true, offset: 8, keepInViewport: true }}
    use:clickOutside={{ callback: anchored.onDismiss, exclude: [anchored.anchor] }}
  >
    <div class="tooltip-scroll">
      {#if popup}{@render popup()}{:else}{content}{/if}
    </div>
  </div>
{:else}
  <div class="tooltip-container {className}">
    {@render children?.()}
    {#if content || popup}
      <div
        class="tooltip {FROSTED_GLASS_EFFECT_CLASS} {position}"
        class:pill={shape === 'pill'}
        class:right-aligned={rightAligned}
      >
        {#if popup}
          {@render popup()}
        {:else}
          {@html content}
        {/if}
      </div>
    {/if}
  </div>
{/if}

<style>
  .tooltip-container {
    position: relative;
    display: flex;
    /* align-items: center; Removed to prevent layout interference */
  }

  .tooltip {
    visibility: hidden;
    background-color: var(--color-surface-glass);
    color: var(--color-text-primary);
    text-align: center;
    border: 1px solid var(--color-border-popover);
    border-radius: 10px;
    padding: 4px 8px;
    position: absolute;
    z-index: 10;
    font-size: 11px;
    white-space: nowrap;
    opacity: 0;
    transition: opacity 0.2s;
    pointer-events: none;
  }

  .tooltip.pill {
    border-radius: 9999px;
  }

  .tooltip.top {
    bottom: 125%; /* Position above */
    left: 50%;
    transform: translateX(-50%);
  }

  /* 只保留旋转方块的外半边，让三角两侧沿用气泡的描边。 */
  .tooltip::after {
    content: '';
    position: absolute;
    width: var(--tooltip-arrow-size, 7px);
    height: var(--tooltip-arrow-size, 7px);
    background-color: inherit;
    border-right: inherit;
    border-bottom: inherit;
    clip-path: polygon(0 100%, 100% 0, 100% 100%);
    transform: translate(-50%, -50%) rotate(var(--tooltip-arrow-angle));
  }

  .tooltip.top::after {
    --tooltip-arrow-angle: 45deg;
    top: 100%;
    left: 50%;
  }

  .tooltip.bottom {
    top: 125%; /* Position below */
    left: 50%;
    transform: translateX(-50%);
  }

  .tooltip.bottom::after {
    --tooltip-arrow-angle: 225deg;
    top: 0;
    left: 50%;
  }

  .tooltip.right {
    left: 100%;
    top: 50%;
    transform: translateY(-50%);
    margin-left: 8px;
  }

  .tooltip.right::after {
    --tooltip-arrow-angle: 135deg;
    --tooltip-arrow-size: 5px;
    top: 50%;
    left: 0;
  }

  .tooltip.left {
    right: 100%;
    top: 50%;
    transform: translateY(-50%);
    margin-right: 8px;
  }

  .tooltip.left::after {
    --tooltip-arrow-angle: -45deg;
    --tooltip-arrow-size: 5px;
    top: 50%;
    left: 100%;
  }

  .tooltip.right-aligned {
    left: auto;
    right: 0;
    transform: translateX(0);
  }

  .tooltip.right-aligned.top::after,
  .tooltip.right-aligned.bottom::after {
    left: auto;
    right: 5.5px;
    transform: translateY(-50%) rotate(var(--tooltip-arrow-angle));
  }

  .tooltip.anchored {
    position: fixed;
    inset: auto;
    transform: none;
    z-index: 5000;
    width: max-content;
    max-width: min(32rem, calc(100vw - 24px));
    text-align: start;
    white-space: normal;
    overflow-wrap: anywhere;
    pointer-events: auto;
  }

  .tooltip.anchored:global([data-placement]) {
    visibility: visible;
    opacity: 1;
  }

  .tooltip.anchored:global([data-placement='top'])::after {
    --tooltip-arrow-angle: 45deg;
    top: 100%;
    left: var(--arrow-x);
  }

  .tooltip.anchored:global([data-placement='bottom'])::after {
    --tooltip-arrow-angle: 225deg;
    top: 0;
    left: var(--arrow-x);
  }

  .tooltip-scroll {
    max-height: min(40dvh, 16rem);
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  @media (hover: hover) {
    .tooltip-container:hover .tooltip {
      visibility: visible;
      opacity: 1;
    }
  }
</style>

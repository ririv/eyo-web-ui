<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { Maximize2, X } from '@lucide/svelte';
  import { clickOutside } from '@ririv/shared-kit';
  import { IconButton, useDismissLayer } from '@ririv/shared-kit-svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade } from 'svelte/transition';
  import * as m from '$lib/paraglide/messages.js';
  import { readViewportGeometry, subscribeViewportGeometry } from '$lib/viewport/visualViewport';
  import { placeFloatingSurface, type FloatingSurfacePlacement } from './floatingSurfacePlacement';

  let { title, anchor, icon, children, onClose, onExpand, contentScroll = 'surface' }: {
    title: string;
    anchor: HTMLElement | Range;
    icon?: Snippet;
    children: Snippet;
    onClose: () => void;
    onExpand?: () => void;
    contentScroll?: 'surface' | 'owned';
  } = $props();
  let frame = $state<HTMLDivElement>();
  let content = $state<HTMLDivElement>();
  let contentHeight = $state<number>();
  let placement = $state.raw<FloatingSurfacePlacement | null>(null);
  useDismissLayer(() => true, () => onClose());

  $effect(() => {
    const node = content;
    if (!node) return;
    // 测的是不参与外壳动画的内层；释义换高时只让外层做一次高度过渡。
    const observer = new ResizeObserver(([entry]) => { contentHeight = entry.contentRect.height; });
    observer.observe(node);
    return () => observer.disconnect();
  });

  $effect(() => {
    const container = frame;
    const target = anchor;
    if (!container) return;
    const element = target instanceof HTMLElement ? target : target.commonAncestorContainer;
    const measure = () => {
      const bounds = container.getBoundingClientRect();
      const viewport = readViewportGeometry();
      const visible = {
        left: bounds.left, right: bounds.right,
        top: Math.max(bounds.top, viewport.top),
        bottom: Math.min(bounds.bottom, viewport.top + viewport.height),
      };
      const targetBounds = target instanceof HTMLElement
        ? [target.getBoundingClientRect()]
        : Array.from(target.getClientRects());
      let next: FloatingSurfacePlacement | null = null;
      if (element.isConnected) {
        for (const rect of targetBounds) {
          next = placeFloatingSurface(visible, rect);
          if (next) break;
        }
      }
      placement = next ? { ...next, edge: next.edge + (next.side === 'above'
        ? bounds.bottom - visible.bottom : visible.top - bounds.top) } : null;
      if (!next) onClose();
    };
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    if (element.parentElement) observer.observe(element.parentElement);
    window.addEventListener('scroll', measure, true);
    const unsubscribe = subscribeViewportGeometry(measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', measure, true);
      unsubscribe();
    };
  });

  function focusWindow(node: HTMLElement) {
    const previous = document.activeElement;
    void tick().then(() => { if (node.isConnected) node.focus({ preventScroll: true }); });
    return { destroy() {
      if (node.contains(document.activeElement) && previous instanceof HTMLElement && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    } };
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }
</script>

<div bind:this={frame} class="floating-surface-frame">
  <div class="floating-position" class:unplaced={placement === null}
    data-anchor-side={placement?.side}
    style:--floating-left={placement ? `${placement.left}px` : undefined}
    style:--floating-edge={placement ? `${placement.edge}px` : undefined}
    style:--floating-width={placement ? `${placement.width}px` : undefined}
    style:--floating-height={placement ? `${placement.maxHeight}px` : undefined}
    style:--floating-arrow={placement ? `${placement.arrow}px` : undefined}
    in:fade={{ duration: prefersReducedMotion.current ? 0 : 140 }}>
    <span class="anchor-tip" aria-hidden="true"></span>
    <div role="dialog" tabindex="-1" aria-label={title} {onkeydown} use:focusWindow
      use:clickOutside={{ callback: onClose, exclude: [anchor instanceof HTMLElement ? anchor : undefined] }}
      class="floating-surface pointer-events-auto flex min-h-0 min-w-0 flex-col overflow-hidden outline-none"
      style:height={contentHeight === undefined ? undefined : `${contentHeight}px`}>
      <div bind:this={content} class="floating-content flex min-h-0 shrink-0 flex-col">
        <header class="flex shrink-0 items-center gap-1 py-1 ps-4 pe-2">
          {@render icon?.()}
          <h2 class="min-w-0 flex-1 break-words text-base font-semibold leading-tight text-text-primary">{title}</h2>
          {#if onExpand}
            <IconButton title={m.floating_surface_expand()} class="touch-target" onclick={onExpand}>
              <Maximize2 size={16} />
            </IconButton>
          {/if}
          <IconButton title={m.common_close()} class="touch-target" onclick={onClose}>
            <X size={18} />
          </IconButton>
        </header>
        <div class="min-h-0 w-full flex-1 {contentScroll === 'surface'
          ? 'overflow-y-auto overscroll-contain' : 'flex flex-col overflow-hidden'}">{@render children()}</div>
      </div>
    </div>
  </div>
</div>

<style>
  .floating-surface-frame {
    position: absolute;
    inset: var(--app-header-height) max(.75rem, var(--app-safe-area-right))
      max(.75rem, var(--app-composer-safe-bottom)) max(.75rem, var(--app-safe-area-left));
    z-index: 75;
    pointer-events: none;
  }

  .floating-position {
    position: absolute;
    left: var(--floating-left);
    width: var(--floating-width);
  }

  .floating-position[data-anchor-side='above'] { bottom: var(--floating-edge); }
  .floating-position[data-anchor-side='below'] { top: var(--floating-edge); }
  .unplaced { visibility: hidden; }

  .floating-surface {
    position: relative;
    box-sizing: content-box;
    max-height: calc(var(--floating-height) - 2px);
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-card);
    background: var(--color-bg-primary);
    box-shadow: var(--shadow-app-popover);
  }

  .floating-content {
    max-height: calc(var(--floating-height) - 2px);
  }

  @media (prefers-reduced-motion: no-preference) {
    .floating-surface { transition: height var(--motion-normal) ease-out; }
  }

  .anchor-tip {
    position: absolute;
    z-index: 1;
    left: var(--floating-arrow);
    width: 22px;
    height: 12px;
    background: var(--color-border-strong);
    clip-path: polygon(50% 0, 100% 100%, 0 100%);
    transform: translateX(-50%);
  }

  .anchor-tip::after {
    content: '';
    position: absolute;
    inset: 1.5px 1.5px 0;
    background: var(--color-bg-primary);
    clip-path: inherit;
  }

  [data-anchor-side='above'] .anchor-tip { bottom: -11px; transform: translateX(-50%) scaleY(-1); }
  [data-anchor-side='below'] .anchor-tip { top: -11px; }
</style>

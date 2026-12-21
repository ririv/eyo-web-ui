<script lang="ts">
  import type { Snippet } from 'svelte';
  import { X } from '@lucide/svelte';
  import { useDismissLayer } from '../../lib/dismissLayer.svelte';
  import IconButton from './IconButton.svelte';
  import ModalLayer from './ModalLayer.svelte';

  let {
    isOpen,
    title,
    closeLabel,
    onClose,
    onEscape,
    onAfterClose,
    headingIcon,
    actions,
    contentLayout = 'scroll',
    description,
    size = 'standard',
    heading = 'visible',
    portalTarget,
    children,
  }: {
    isOpen: boolean;
    title: string;
    closeLabel: string;
    onClose: () => void;
    onEscape?: () => void;
    onAfterClose?: () => void;
    headingIcon?: Snippet;
    actions?: Snippet;
    contentLayout?: 'scroll' | 'contained';
    description?: string;
    size?: 'standard' | 'wide' | 'workspace' | 'fullscreen';
    /** 内容已提供关闭入口时，隐藏默认标题栏但保留对话框的无障碍标题。 */
    heading?: 'visible' | 'screenReaderOnly';
    portalTarget?: HTMLElement | string;
    children: Snippet;
  } = $props();

  const titleId = $props.id();
  const descriptionId = `${titleId}-description`;
  const fullscreen = $derived(size === 'fullscreen');
  const fillPanel = $derived(size === 'workspace' || fullscreen);
  const panelSize = {
    standard: 'max-h-[calc(100dvh-2.5rem)] max-w-[22rem]',
    wide: 'max-h-[calc(100dvh-2.5rem)] max-w-lg',
    workspace: 'h-[min(35rem,calc(100dvh-6rem))] max-w-[min(50rem,86dvw)]',
    fullscreen: '',
  } as const;
  useDismissLayer(
    () => isOpen,
    () => (onEscape ?? onClose)(),
  );
</script>

{#if isOpen}
  <ModalLayer
    {onClose}
    {onEscape}
    {closeLabel}
    {portalTarget}
    {onAfterClose}
    ariaLabelledby={titleId}
    layout={fullscreen ? 'fullscreen' : 'centered'}
    ariaDescribedby={description ? descriptionId : undefined}
    panelClass="flex w-full flex-col {panelSize[size]}"
  >
    <div
      class="flex min-h-0 flex-1 flex-col"
      style:--dialog-padding-inline="1rem"
      style:--dialog-control-edge="0.5rem"
    >
      {#if heading === 'visible'}
        <div class="flex shrink-0 items-center gap-2 px-[var(--dialog-padding-inline)] pt-2">
          {@render headingIcon?.()}
          <h3 id={titleId} class="min-w-0 flex-1 text-base font-semibold text-text-primary">
            {title}
          </h3>
          {@render actions?.()}
          <!-- 关闭按钮外缘距面板 --dialog-control-edge；内容里贴边的控件与它对齐同一条线。 -->
          <IconButton
            title={closeLabel}
            onclick={onClose}
            class="touch-target -me-[calc(var(--dialog-padding-inline)-var(--dialog-control-edge))] focus-visible:ring-1 focus-visible:ring-border-strong"
          >
            <X size={18} />
          </IconButton>
        </div>
      {:else}
        <h3 id={titleId} class="sr-only">{title}</h3>
      {/if}
      <div
        class="min-h-0 {fillPanel
          ? 'relative flex-1 overflow-hidden'
          : contentLayout === 'contained'
            ? 'flex flex-col overflow-hidden'
            : 'overflow-y-auto overscroll-contain'}"
      >
        {#if description}
          <p
            id={descriptionId}
            class="px-[var(--dialog-padding-inline)] pt-2 text-sm leading-5 text-text-secondary"
          >
            {description}
          </p>
        {/if}
        {@render children()}
      </div>
    </div>
  </ModalLayer>
{/if}

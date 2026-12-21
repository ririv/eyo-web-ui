<script lang="ts">
  import type { Snippet } from 'svelte';
  import { ChevronDown } from '@lucide/svelte';
  import { Tooltip } from '@ririv/shared-kit-svelte';
  import AdaptivePopover, { type CloseThen } from '$lib/components/ui/AdaptivePopover.svelte';
  import {
    APP_COMPOSER_CONTROL_CLASS,
    APP_COMPOSER_CONTROL_OPEN_CLASS,
    APP_COMPOSER_CONTROL_WIDTH_CLASS,
  } from '$lib/styles/appControls';

  let {
    label,
    valueLabel,
    title,
    isOpen = $bindable(false),
    onOpen,
    icon,
    leadingAction,
    header,
    fixedContent,
    children: menuContent,
  }: {
    /** 控件名，同时用作浮层标题与读屏标签。 */
    label: string;
    /** 按钮上显示的当前值。 */
    valueLabel: string;
    /** 悬浮提示；默认是「控件名：当前值」。 */
    title?: string;
    isOpen?: boolean;
    /** 每次展开前调用，用于刷新数据或重置浏览位置。 */
    onOpen?: () => void;
    icon: Snippet;
    /** 仅在悬浮或键盘聚焦时替换左侧图标，触屏仍使用菜单内的等价操作。 */
    leadingAction?: { label: string; icon: Snippet; onclick: () => void };
    /** 标题行右侧的附加内容，例如设置入口或当前环境名。 */
    header?: Snippet<[CloseThen]>;
    /** 位于选项滚动区上方的操作栏。 */
    fixedContent?: Snippet;
    children: Snippet;
  } = $props();

  let triggerElement = $state<HTMLButtonElement>();
  let leadingActionElement = $state<HTMLButtonElement>();

  let accessibleLabel = $derived(`${label}：${valueLabel}`);

  function toggleOpen() {
    if (!isOpen) onOpen?.();
    isOpen = !isOpen;
  }
</script>

<div class="relative">
  <div class="composer-select-trigger group/composer-select relative">
    <button
      bind:this={triggerElement}
      type="button"
      class="{APP_COMPOSER_CONTROL_CLASS} {APP_COMPOSER_CONTROL_WIDTH_CLASS} {isOpen
        ? APP_COMPOSER_CONTROL_OPEN_CLASS
        : ''}"
      aria-label={accessibleLabel}
      aria-expanded={isOpen}
      title={title ?? accessibleLabel}
      onclick={toggleOpen}
    >
      {#if leadingAction}
        <span class="composer-select-leading-icon flex shrink-0 group-hover/composer-select:opacity-0">
          {@render icon()}
        </span>
      {:else}
        {@render icon()}
      {/if}
      <span class="truncate">{valueLabel}</span>
      <ChevronDown
        size={13}
        class="shrink-0 transition-transform duration-[var(--motion-fast)] {isOpen
          ? 'rotate-180'
          : ''}"
      />
    </button>
    {#if leadingAction}
      <!-- 两个独立按钮：图标位快捷操作，文字和箭头仍打开菜单。 -->
      <div class="pointer-events-none absolute inset-y-0 start-0 w-[30px]">
        <Tooltip className="h-full w-full" shape="pill">
          {#snippet popup()}{leadingAction?.label}{/snippet}
          <button
            bind:this={leadingActionElement}
            type="button"
            class="composer-select-leading-action group/leading-action pointer-events-none flex h-full w-full cursor-pointer items-center justify-center rounded-control ps-1 text-text-secondary opacity-0 hover:text-text-primary group-hover/composer-select:pointer-events-auto group-hover/composer-select:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-accent/40 focus-visible:outline-none"
            aria-label={leadingAction?.label}
            onclick={() => {
              leadingAction?.onclick();
              if (document.activeElement === leadingActionElement) triggerElement?.focus();
            }}
          >
            <span class="grid size-5 place-items-center rounded-control transition duration-[var(--motion-fast)] group-hover/leading-action:bg-text-primary/12 group-active/leading-action:bg-text-primary/18 group-active/leading-action:duration-0 motion-safe:group-active/leading-action:scale-90">
              {#if leadingAction}{@render leadingAction.icon()}{/if}
            </span>
          </button>
        </Tooltip>
      </div>
    {/if}
  </div>

  <AdaptivePopover
    {isOpen}
    {label}
    onClose={() => (isOpen = false)}
    align="start"
    exclude={[triggerElement, leadingActionElement]}
    portalAnchor={triggerElement}
    popoverClass="mb-2 w-64 max-w-[calc(100vw-2rem)] p-[var(--menu-inset)]"
    sheetActions={header}
    sheetFixedContent={fixedContent}
  >
    {#snippet children(form, closeThen)}
      {#if form === 'sheet'}
        {@render menuContent()}
      {:else}
        <div class="app-list-inset flex items-center gap-2 py-0.5">
          <span class="min-w-0 flex-1 truncate text-[11px] font-semibold text-text-muted">
            {label}
          </span>
          {@render header?.(closeThen)}
        </div>
        {@render fixedContent?.()}
        <!-- 选项可能很长（SSH 配置、目录列表），浮层自身限高，不要把气泡撑到屏幕外。 -->
        <div class="max-h-[min(24rem,60vh)] overflow-y-auto overscroll-contain">
          {@render menuContent()}
        </div>
      {/if}
    {/snippet}
  </AdaptivePopover>
</div>

<style>
  .composer-select-trigger:has(.composer-select-leading-action:focus-visible) .composer-select-leading-icon {
    opacity: 0;
  }
</style>

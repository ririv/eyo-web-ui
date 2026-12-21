<script lang="ts">
  import { useDismissLayer } from '../../lib/dismissLayer.svelte';
  import { useActionMenuViewport } from '../../lib/actionMenuViewport';
  import { tick } from 'svelte';
  import { fly, scale } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { clickOutside, portal, POPOVER_GLASS_SURFACE_CLASS } from '@ririv/shared-kit';
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { ActionMenuItem } from './ActionMenuItem';
  import AppListRow from './AppListRow.svelte';

  let {
    open,
    items,
    side = 'top',
    align = 'end',
    exclude = [],
    triggerElement,
    onClose,
    header,
    footer,
    itemLeading,
    portalTarget = 'body',
    dismissBackdropLabel,
    dismissOnBack = true,
    fitContentWidth = false,
    matchTriggerWidth = false,
    focusOnOpen = false,
    motion = 'scale',
    onVisibilityProgress,
    class: className = '',
    ...rest
  }: Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'style' | 'role'> & {
    open: boolean;
    items: ActionMenuItem[];
    side?: 'top' | 'bottom' | 'auto';
    align?: 'start' | 'center' | 'end';
    exclude?: Array<HTMLElement | undefined>;
    triggerElement: HTMLElement | undefined;
    onClose: () => void;
    /** 菜单顶部的只读信息，不应包含可交互控件。 */
    header?: Snippet;
    /** 菜单底部的只读信息，例如消息时间。 */
    footer?: Snippet;
    /** 菜单项图标不是 Svelte 组件时（例如插件提供的渲染器），由调用方按项渲染前置内容。 */
    itemLeading?: Snippet<[ActionMenuItem]>;
    /** 菜单挂载的位置。只有部分区域可交互的宿主（例如副屏覆盖层）需要挂到自己的根节点里。 */
    portalTarget?: HTMLElement | string;
    /** 提供时，点菜单外只关闭菜单，不触发下方的控件。 */
    dismissBackdropLabel?: string;
    /**
     * 是否登记到宿主返回栈，让返回键先关菜单。菜单项会以 replace 方式改写当前路由时
     * 应关闭：关菜单时退掉哨兵记录会把路由一并退回旧值。
     */
    dismissOnBack?: boolean;
    /** 只让外层菜单随内容定宽，不改变菜单项的大小；与触发元素等宽时不生效。 */
    fitContentWidth?: boolean;
    /** 菜单宽度与触发元素一致，用于下拉选择框。 */
    matchTriggerWidth?: boolean;
    /** 表单选择器打开时聚焦当前选项，支持方向键和 Escape。 */
    focusOnOpen?: boolean;
    /** 外观动效；下落式菜单从上方轻微滑入。 */
    motion?: 'scale' | 'drop';
    /** 触发器的伴随装饰可跟随同一条淡入淡出进度。 */
    onVisibilityProgress?: (visibility: number) => void;
    class?: string;
  } = $props();

  useDismissLayer(
    () => dismissOnBack && open,
    () => dismissMenu(),
  );
  const viewport = useActionMenuViewport();

  let menuElement = $state<HTMLDivElement>();
  let menuStyle = $state('');
  let coordinatedOpacity = $state(0);
  const widthClass = $derived(matchTriggerWidth ? 'min-w-0'
    : fitContentWidth ? 'w-max max-w-[calc(100vw-1.25rem)]' : 'min-w-40');

  function menuTransition(node: HTMLElement) {
    const drop = motion === 'drop';
    const duration = prefersReducedMotion.current ? 0 : drop ? 200 : 100;
    const startScale = 0.97;
    const startY = -10;
    const timing = { duration, opacity: 0, easing: cubicOut };
    const updateCompanion = onVisibilityProgress;
    if (!updateCompanion)
      return drop ? fly(node, { ...timing, y: startY }) : scale(node, { ...timing, start: startScale });
    const transform = getComputedStyle(node).transform;
    const baseTransform = transform === 'none' ? '' : transform;
    return {
      duration: timing.duration,
      easing: timing.easing,
      css: (visible: number) => {
        const effect = drop
          ? `translateY(${startY * (1 - visible)}px)`
          : `scale(${startScale + (1 - startScale) * visible})`;
        return `transform: ${baseTransform} ${effect};`;
      },
      tick(visible: number) {
        // 退场会暂停菜单分支的响应式样式更新，所以直接写入两边的透明度。
        node.style.opacity = String(visible);
        // 同时保留最新值，菜单重定位时不会被样式绑定覆盖。
        coordinatedOpacity = visible;
        updateCompanion(visible);
      },
    };
  }

  function dismissMenu() {
    if (focusOnOpen) triggerElement?.focus({ preventScroll: true });
    onClose();
  }

  function selectItem(item: ActionMenuItem) {
    if (item.disabled) return;
    item.onSelect();
    dismissMenu();
  }

  function enabledRows() {
    return Array.from(menuElement?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
  }

  function onMenuKeydown(event: KeyboardEvent) {
    if (!focusOnOpen) return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
      }
      dismissMenu();
      return;
    }
    const rows = enabledRows();
    const activeIndex = rows.findIndex((row) => row === document.activeElement);
    const last = rows.length - 1;
    if (last < 0) return;
    let next: number;
    switch (event.key) {
      case 'ArrowDown': next = activeIndex === last ? 0 : activeIndex + 1; break;
      case 'ArrowUp': next = activeIndex <= 0 ? last : activeIndex - 1; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      default: return;
    }
    event.preventDefault();
    rows[next].focus();
  }

  function updateMenuPosition() {
    if (!triggerElement || !menuElement) return;

    const triggerRect = triggerElement.getBoundingClientRect();
    // 定位使用布局尺寸；入场缩放会改变可见尺寸，但不应改变菜单的锚点。
    const menuWidth = matchTriggerWidth ? triggerRect.width : menuElement.offsetWidth;
    const menuHeight = menuElement.offsetHeight;
    const viewportPadding = 10;
    const offset = 8;
    let left = triggerRect.left;

    if (align === 'center') {
      left = triggerRect.left + triggerRect.width / 2 - menuWidth / 2;
    } else if (align === 'end') {
      left = triggerRect.right - menuWidth;
    }

    left = Math.max(
      viewportPadding,
      Math.min(left, window.innerWidth - menuWidth - viewportPadding),
    );

    if (side === 'auto') {
      const { top: viewportTop, height } = viewport.read();
      const viewportBottom = viewportTop + height;
      const below = Math.max(0, viewportBottom - triggerRect.bottom - offset - viewportPadding);
      const above = Math.max(0, triggerRect.top - viewportTop - offset - viewportPadding);
      const naturalHeight = menuElement.scrollHeight + menuElement.offsetHeight - menuElement.clientHeight;
      const placeBelow = naturalHeight <= below || below >= above;
      const heightLimit = placeBelow ? below : above;
      const top = placeBelow
        ? triggerRect.bottom + offset
        : triggerRect.top - offset - Math.min(naturalHeight, heightLimit);
      menuStyle = `left: ${left}px; top: ${top}px; max-height: ${heightLimit}px;${matchTriggerWidth ? ` width: ${menuWidth}px;` : ''}`;
      return;
    }

    let top = side === 'top' ? triggerRect.top - menuHeight - offset : triggerRect.bottom + offset;
    top = Math.max(
      viewportPadding,
      Math.min(top, window.innerHeight - menuHeight - viewportPadding),
    );

    menuStyle = `left: ${left}px; top: ${top}px;${matchTriggerWidth ? ` width: ${menuWidth}px;` : ''}`;
  }

  function watchPosition() {
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    let disposed = false;
    let pending = false;
    const unsubscribe = side === 'auto' ? viewport.subscribe(() => {
      if (pending) return;
      pending = true;
      // 宿主先发布几何，等表单应用新高度，再量触发框的位置。
      void tick().then(() => {
        pending = false;
        if (!disposed && open) updateMenuPosition();
      });
    }) : undefined;
    return () => {
      disposed = true;
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
      unsubscribe?.();
    };
  }

  $effect(() => {
    if (!open || !triggerElement) return;
    let active = true;
    let stopWatching: (() => void) | undefined;
    void tick().then(() => {
      if (!active) return;
      updateMenuPosition();
      stopWatching = watchPosition();
      if (focusOnOpen) {
        const rows = enabledRows();
        (rows.find((row) => row.getAttribute('aria-checked') === 'true') ?? rows[0])
          ?.focus({ preventScroll: true });
      }
    });
    return () => {
      active = false;
      stopWatching?.();
    };
  });
</script>

{#if open && dismissBackdropLabel !== undefined}
  <!-- 点击层不参与菜单退场；关闭后立即归还页面的点击权限。 -->
  <button
    type="button"
    class="fixed inset-0 z-[999] cursor-default border-0 bg-transparent"
    aria-label={dismissBackdropLabel}
    onclick={dismissMenu}
    use:portal={portalTarget}
  ></button>
{/if}

{#if open}
  <div
    {...rest}
    bind:this={menuElement}
    class="fixed z-[1000] {widthClass} {side === 'auto'
      ? 'overflow-x-hidden overflow-y-auto overscroll-contain'
      : 'overflow-hidden'} rounded-menu p-[var(--menu-inset)] {POPOVER_GLASS_SURFACE_CLASS} {className}"
    style={menuStyle}
    style:opacity={onVisibilityProgress ? coordinatedOpacity : undefined}
    role="menu"
    tabindex="-1"
    onmousedown={(event) => event.stopPropagation()}
    onkeydown={onMenuKeydown}
    transition:menuTransition
    use:portal={portalTarget}
    use:clickOutside={{
      callback: onClose,
      enabled: open && dismissBackdropLabel === undefined,
      exclude,
      capture: false,
    }}
  >
    {@render header?.()}
    {#each items as item (item.id)}
      {#if item.separatorBefore}
        <div role="separator" class="my-1 h-px bg-border-subtle"></div>
      {/if}
      {#snippet itemIcon()}
        {#if itemLeading}
          {@render itemLeading(item)}
        {:else if item.icon}
          <item.icon size={15} />
        {/if}
      {/snippet}
      <AppListRow
        tone={item.tone ?? 'default'}
        radius="menu"
        disabled={item.disabled}
        role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
        ariaChecked={item.checked}
        trailing={item.meta}
        leading={itemLeading || item.icon ? itemIcon : undefined}
        leadingColor="inherit"
        onclick={() => selectItem(item)}
      >
        <span class="truncate font-medium">{item.label}</span>
      </AppListRow>
    {/each}
    {@render footer?.()}
  </div>
{/if}

<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import { slide } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { Check, ChevronDown, ChevronRight } from '@lucide/svelte';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';

  type RowIcon = Component<{ size?: number | string; class?: string; strokeWidth?: number }>;

  let {
    icon,
    title,
    badge,
    description,
    status,
    alert,
    value,
    /** navigate 进二级页，select 是同组内的单选项，static 只承载右侧控件。 */
    role = 'static',
    /** 箭头是否可见，由拥有导航结构的父组件决定，行本身不判断屏幕布局。 */
    chevron = 'always',
    align = 'start',
    active = false,
    disabled = false,
    onclick,
    leading,
    trailing,
    startControl,
    endControl,
    detail,
    disclosure,
  }: {
    icon?: RowIcon;
    title: string;
    /** 紧贴标题的属性标记，例如账号套餐。 */
    badge?: string;
    /** 固定说明，不随状态变化；行本身只有标题和说明两行，状态变化不会让它跳动。 */
    description?: string | Snippet;
    /** 当前状态，例如连接进度；显示在行下方的展开块中，通常在开关打开后才给出。 */
    status?: string;
    /** 需要用户处理的失败或缺失提示，同样显示在展开块中。 */
    alert?: string;
    value?: string;
    role?: 'navigate' | 'select' | 'static';
    chevron?: 'always' | 'never';
    align?: 'start' | 'center';
    active?: boolean;
    disabled?: boolean;
    onclick?: () => void;
    leading?: Snippet;
    trailing?: Snippet;
    /** 独立交互控件放在主按钮外，与主按钮共用整行背景。 */
    startControl?: Snippet;
    endControl?: Snippet;
    /** 展开块中状态与提示之后的操作内容，例如配对表单；对齐由展开块负责，内容本身不加左右内缩。 */
    detail?: Snippet;
    /** 展开的是同组列表行时，整行占满卡片，由内层行控制文字内边距。 */
    disclosure?: { id: string; expanded: boolean; detailLayout?: 'rows' | 'inset' };
  } = $props();

  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const expanded = $derived(disclosure ? disclosure.expanded : Boolean(status || alert || detail));
  const fullWidthRows = $derived(disclosure?.detailLayout === 'rows');
  const hasSideControls = $derived(Boolean(startControl || endControl));

  const ROW_CONTENT_CLASS = 'flex w-full min-h-12 items-center gap-3 py-2.5 text-left';
  const ROW_SURFACE_CLASS = 'rounded-control transition-colors duration-[var(--motion-fast)]';
  const ROW_INSET_CLASS = 'px-[var(--settings-group-inline-inset)]';
  const activeBackground = $derived(active && role === 'navigate' ? 'bg-surface-selected' : '');
  const contentClass = $derived(
    hasSideControls ? 'min-w-0 flex-1 px-1' : `${ROW_INSET_CLASS} ${ROW_SURFACE_CLASS}`,
  );
  const alignmentClass = $derived(align === 'center' ? 'justify-center' : '');
</script>

<!--
  设置行统一由这里表达：左侧图标、主副文案、右侧当前值与控件。
  行本身保持透明，仅在悬浮或选中时出现轻背景，不依赖卡片和分隔线。
-->
{#snippet body()}
  {#if leading}
    <span
      class="flex h-5 w-5 shrink-0 items-center justify-center {active
        ? 'text-text-primary'
        : 'text-text-muted'}"
    >
      {@render leading()}
    </span>
  {:else if icon}
    {@const Icon = icon}
    <span
      class="flex h-5 w-5 shrink-0 items-center justify-center {active
        ? 'text-text-primary'
        : 'text-text-muted'}"
    >
      <Icon size={18} strokeWidth={2} />
    </span>
  {/if}

  <span class="flex min-w-0 flex-col gap-0.5" class:flex-1={align === 'start'}>
    <span class="flex min-w-0 items-center gap-2">
      <span class="truncate text-sm font-medium text-text-primary">{title}</span>
      {#if badge}
        <span
          class="shrink-0 rounded-full bg-surface-active px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-text-secondary"
        >
          {badge}
        </span>
      {/if}
    </span>
    {#if description}
      <span class="text-xs leading-relaxed text-text-muted">
        {#if typeof description === 'string'}{description}{:else}{@render description()}{/if}
      </span>
    {/if}
  </span>

  {#if value}
    <span class="max-w-[45%] shrink-0 truncate text-[13px] text-text-tertiary">{value}</span>
  {/if}

  {@render trailing?.()}

  {#if disclosure}
    <ChevronDown
      size={16}
      class="shrink-0 text-text-faint motion-safe:transition-transform {disclosure.expanded ? 'rotate-180' : ''}"
      aria-hidden="true"
    />
  {:else if role === 'navigate' && chevron === 'always'}
    <ChevronRight size={16} class="shrink-0 text-text-faint" aria-hidden="true" />
  {:else if role === 'select'}
    <span class="flex h-4 w-4 shrink-0 items-center justify-center text-accent">
      {#if active}
        <Check size={16} strokeWidth={3} />
      {/if}
    </span>
  {/if}
{/snippet}

{#snippet row()}
  {#if onclick}
    <button
      type="button"
      class="{ROW_CONTENT_CLASS} {contentClass} {alignmentClass} {hasSideControls
        ? ''
        : `hover:bg-surface-hover ${activeBackground}`}"
      aria-current={role === 'navigate' && active ? 'page' : undefined}
      aria-pressed={role === 'select' ? active : undefined}
      aria-expanded={disclosure?.expanded}
      aria-controls={disclosure?.expanded ? disclosure.id : undefined}
      {disabled}
      {onclick}
    >
      {@render body()}
    </button>
  {:else}
    <div class="{ROW_CONTENT_CLASS} {contentClass} {alignmentClass}">
      {@render body()}
    </div>
  {/if}
{/snippet}

<!--
  状态与提示不挤进行内，而是在行下方展开成内容块；行和展开块包在一起，分组分隔线才不会把它们切开。
  普通详情与标题文字列对齐，块内的行不再额外缩进；展开同组列表时则由内层行控制内缩，
  让悬浮高亮和点击区域都能覆盖卡片的整行。
-->
<div>
  {#if hasSideControls}
    <div
      class="flex min-w-0 items-center gap-1 {ROW_SURFACE_CLASS} {ROW_INSET_CLASS} {onclick
        ? 'hover:bg-surface-hover'
        : ''} {activeBackground}"
    >
      {@render startControl?.()}
      {@render row()}
      {@render endControl?.()}
    </div>
  {:else}
    {@render row()}
  {/if}
  {#if expanded}
    <div
      id={disclosure?.id}
      class={[
        !fullWidthRows && [
          'pb-3 pr-[var(--settings-group-inline-inset)]',
          icon || leading ? 'pl-[calc(var(--settings-group-inline-inset)+2rem)]'
            : 'pl-[var(--settings-group-inline-inset)]',
        ],
      ]}
      transition:slide={{ duration: reducedMotion.matches ? 0 : 200, easing: cubicOut }}
    >
      <!-- 间距由内容项承担，随该项一起收起，避免移除时再跳一个 gap。 -->
      <div class={['flex flex-col [&>*+*]:mt-2', !fullWidthRows && '[--settings-group-inline-inset:0px]']}>
        {#if status}
          <p class="text-xs leading-relaxed text-text-secondary">{status}</p>
        {/if}
        {#if alert}
          <p class="text-xs leading-relaxed text-danger" role="alert">{alert}</p>
        {/if}
        {@render detail?.()}
      </div>
    </div>
  {/if}
</div>

<script lang="ts">
  import type { Snippet } from 'svelte';

  type RowTone = 'default' | 'danger';

  let {
    selected = false,
    disabled = false,
    tone = 'default',
    radius = 'list',
    role,
    ariaChecked,
    class: className = '',
    leading,
    leadingColor = 'muted',
    trailing,
    children,
    onclick,
    onActivate,
  }: {
    selected?: boolean;
    disabled?: boolean;
    tone?: RowTone;
    radius?: 'list' | 'menu';
    /** 行本身承担单选项等语义时传入，例如 radiogroup 里的 'radio'。 */
    role?: string;
    ariaChecked?: boolean;
    class?: string;
    leading?: Snippet;
    /** 未选中时，前置内容可跟随行文字颜色。 */
    leadingColor?: 'muted' | 'inherit';
    trailing?: Snippet;
    children?: Snippet;
    /** 整行就是一个按钮。trailing 里不能再放按钮，否则会嵌套。 */
    onclick?: (event: MouseEvent) => void;
    /**
     * 行的主操作。leading 与内容区合成一个按钮，trailing 留在按钮外，
     * 因此可以放编辑、删除这类独立操作。
     */
    onActivate?: (event: MouseEvent) => void;
  } = $props();

  // 每种形态都只能有一个背景类，否则 bg-transparent 会和选中背景互相覆盖。
  const toneClasses: Record<RowTone, string> = {
    default: 'bg-transparent text-text-secondary',
    danger: 'bg-transparent text-danger',
  };
  // 只展示信息的行没有可点的地方，悬浮反馈会让人误以为能点。
  const toneHoverClasses: Record<RowTone, string> = {
    default: 'hover:bg-surface-hover',
    danger: 'hover:bg-danger/10',
  };
  let interactive = $derived(Boolean(onclick || onActivate));

  let rowBaseClass = $derived(
    `${radius === 'menu' ? 'rounded-menu-item' : 'rounded-list-row'} transition-colors duration-[var(--motion-fast)]`,
  );
  const rowDefaultSizeClass = 'min-h-10 px-2.5 py-2 text-[13px]';
  const rowSelectedClass = 'bg-surface-selected text-text-primary hover:bg-surface-hover';
  let rowClass = $derived(
    `flex w-full items-center gap-2.5 text-left ${rowBaseClass} ${className || rowDefaultSizeClass} ${
      selected ? rowSelectedClass : toneClasses[tone]
    } ${!selected && interactive ? toneHoverClasses[tone] : ''} ${disabled ? 'pointer-events-none opacity-50' : ''}`,
  );
</script>

<!--
  leading 与内容区始终由这里排版，三种交互形态共用同一份结构。
  图标容器固定尺寸，保证同一列表里图标宽度不同的行文字仍然左对齐。
-->
{#snippet rowContent()}
  {#if leading}
    <!--
      选中时给图标着色，而不是另外插入一个选中标记。插入元素会改变行内布局，
      选中与未选中的行就对不齐了。
    -->
    <span
      class="flex h-5 w-5 shrink-0 items-center justify-center {selected
        ? 'text-accent'
        : leadingColor === 'muted'
          ? 'text-text-muted'
          : 'text-inherit'}"
    >
      {@render leading()}
    </span>
  {/if}

  <span class="min-w-0 flex-1">
    {@render children?.()}
  </span>
{/snippet}

{#snippet rowTrailing()}
  {#if trailing}
    <!-- 至少占一个图标列宽，单个图标与行首图标、边缘图标按钮同列；更宽的内容照常撑开。 -->
    <span class="flex min-w-5 shrink-0 items-center justify-center gap-1 text-text-muted">
      {@render trailing()}
    </span>
  {/if}
{/snippet}

{#if onclick}
  <button
    type="button"
    {disabled}
    {role}
    aria-checked={ariaChecked}
    class="cursor-pointer border-0 {rowClass}"
    onclick={disabled ? undefined : onclick}
  >
    {@render rowContent()}
    {@render rowTrailing()}
  </button>
{:else if onActivate}
  <div class={rowClass}>
    <button
      type="button"
      {disabled}
      {role}
      aria-checked={ariaChecked}
      class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-left"
      onclick={disabled ? undefined : onActivate}
    >
      {@render rowContent()}
    </button>
    {@render rowTrailing()}
  </div>
{:else}
  <div class={rowClass}>
    {@render rowContent()}
    {@render rowTrailing()}
  </div>
{/if}

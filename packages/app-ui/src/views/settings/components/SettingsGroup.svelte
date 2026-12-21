<script lang="ts">
  import type { Snippet } from 'svelte';
  import { AppSurface } from '@ririv/shared-kit-svelte';

  let {
    title,
    description,
    badge,
    action,
    footer,
    /** 内容区承担整体语义时传入，例如单选列表的 'radiogroup'。 */
    listRole,
    /** 一级菜单等轻量列表不使用卡片；详情内容默认保留分组表面。 */
    plain = false,
    children,
  }: {
    title?: string;
    description?: string;
    /** 紧贴标题的状态标记，例如「使用中」。 */
    badge?: string;
    action?: Snippet;
    footer?: Snippet;
    listRole?: string;
    plain?: boolean;
    /** 省略时只显示标题行，例如总开关关闭后不留空卡片。 */
    children?: Snippet;
  } = $props();
  const hasHeadingRow = $derived(Boolean(title || badge || action));
</script>

<!--
  设置分组只负责标题、内容和说明的垂直节奏。
  详情内容默认使用无描边卡片，并用左右内缩的直线组织卡片内部条目；一级菜单显式使用 plain。
-->
<section class="settings-group min-w-0">
  {#if hasHeadingRow || description}
    <div class="px-1 pb-2">
      <!-- 标题行与右侧操作按中线对齐，说明文字另起一行，避免操作按钮高度把标题顶歪。 -->
      {#if hasHeadingRow}
        <div class="flex min-h-6 items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2">
            {#if title}
              <h2 class="truncate text-[13px] font-semibold text-text-secondary">
                {title}
              </h2>
            {/if}
            {#if badge}
              <span
                class="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-accent"
              >
                {badge}
              </span>
            {/if}
          </div>
          {@render action?.()}
        </div>
      {/if}
      {#if description}
        <p class="text-xs leading-relaxed text-text-muted" class:pt-1={hasHeadingRow}>
          {description}
        </p>
      {/if}
    </div>
  {/if}

  {#if !children}
    <!-- 只有标题行时不渲染内容表面。 -->
  {:else if plain}
    <div class="space-y-1" role={listRole} aria-label={listRole ? title : undefined}>
      {@render children()}
    </div>
  {:else}
    <AppSurface tone="translucent" radius="row" border={false} class="settings-group-surface overflow-hidden">
      <div class="settings-group-list" role={listRole} aria-label={listRole ? title : undefined}>
        {@render children()}
      </div>
    </AppSurface>
  {/if}

  {#if footer}
    <p class="px-1 pt-2 text-xs leading-relaxed text-text-muted">
      {@render footer()}
    </p>
  {/if}
</section>

<style>
  .settings-group {
    --settings-group-inline-inset: 0.75rem;
  }

  .settings-group > :global(.settings-group-surface) {
    background-color: var(--color-settings-group-background);
  }

  .settings-group-list :global(> :not(:last-child)) {
    position: relative;
  }

  .settings-group-list :global(> :not(:last-child))::after {
    position: absolute;
    right: var(--settings-group-inline-inset);
    bottom: 0;
    left: var(--settings-group-inline-inset);
    height: 1px;
    pointer-events: none;
    content: '';
    background: var(--color-border-subtle);
  }
</style>

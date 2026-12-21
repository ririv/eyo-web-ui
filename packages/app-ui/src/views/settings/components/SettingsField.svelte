<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    id,
    label,
    description,
    action,
    /** 校验或操作失败原因，与标签同行显示，出现和消失都不改变字段高度。 */
    error,
    /** 控件是一组选项而非单个表单元素时置为 true，此时用 span + aria-labelledby 关联。 */
    group = false,
    children,
  }: {
    id: string;
    label: string;
    description?: Snippet;
    action?: Snippet;
    error?: string;
    group?: boolean;
    children: Snippet;
  } = $props();
</script>

<!-- 表单字段：标签、控件、说明三段式，说明放在控件下方且不喧宾夺主。 -->
<div class="flex flex-col gap-1.5 px-[var(--settings-group-inline-inset)] py-2.5">
  <div class="flex min-w-0 gap-2 {action ? 'items-center' : 'items-baseline'}">
    {#if group}
      <span id="{id}-label" class="shrink-0 text-[13px] font-medium text-text-secondary"
        >{label}</span
      >
    {:else}
      <label for={id} class="shrink-0 text-[13px] font-medium text-text-secondary">{label}</label>
    {/if}
    {#if error}
      <span class="min-w-0 truncate text-xs text-danger" role="alert" title={error}>{error}</span>
    {/if}
    {#if action}
      <div class="ml-auto shrink-0">{@render action()}</div>
    {/if}
  </div>
  {@render children()}
  {#if description}
    <p class="text-xs leading-relaxed text-text-muted">{@render description()}</p>
  {/if}
</div>

<script lang="ts">
  import RequestQueueHint from './RequestQueueHint.svelte';
  import type { Snippet } from 'svelte';
  import type { CircleAlert } from '@lucide/svelte';

  type LucideIconComponent = typeof CircleAlert;

  /**
   * 底部请求卡片的统一外壳：标题、可滚动的正文和固定在底部的操作区。
   * 审批、询问和 MCP 请求只提供正文与按钮，表面、间距和高度约束由这里统一。
   */
  let {
    title,
    icon: Icon,
    iconClass = 'text-text-secondary',
    remainingRequests = 0,
    viewportHeight,
    actionColumns = 2,
    children,
    actions,
    feedback,
  }: {
    title: string;
    icon: LucideIconComponent;
    /** 只有风险提示类请求才使用强调色，其余保持中性。 */
    iconClass?: string;
    remainingRequests?: number;
    /** 当前可视高度，卡片不超过标题栏与底部安全区之间的空间。 */
    viewportHeight: number;
    actionColumns?: 1 | 2;
    children: Snippet;
    actions: Snippet;
    /** 提交反馈占满操作区一行，和操作按钮一起留在卡片内。 */
    feedback?: Snippet;
  } = $props();
</script>

<div
  class="request-card-surface flex w-full flex-col overflow-hidden rounded-[22px] bg-bg-secondary shadow-[0_4px_16px_-4px_rgba(0,0,0,0.08)] dark:border dark:border-border-subtle"
  style="max-height: calc({viewportHeight}px - var(--app-header-height) - var(--app-composer-safe-bottom) - 1rem);"
>
  <div
    class="selectable-content request-card-content min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-3"
  >
    <div class="mb-2 flex items-center gap-2">
      <Icon size={16} class="shrink-0 {iconClass}" strokeWidth={2.25} />
      <h3 class="text-[14px] font-semibold text-text-primary">{title}</h3>
      <RequestQueueHint remaining={remainingRequests} />
    </div>
    {@render children()}
  </div>

  <div
    class="request-card-actions grid max-h-[45%] shrink-0 gap-1.5 overflow-y-auto overscroll-contain px-4 pt-1 pb-4 {actionColumns ===
    1
      ? 'grid-cols-1'
      : 'grid-cols-2'}"
  >
    {#if feedback}
      <div class="col-span-full min-w-0">
        {@render feedback()}
      </div>
    {/if}
    {@render actions()}
  </div>
</div>

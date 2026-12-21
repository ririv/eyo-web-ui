<script lang="ts">
  import type { Snippet } from 'svelte';
  import { AGENT_EVENT_DETAIL_SURFACE_CLASS } from './styles.js';

  let { children, surface = 'filled' }: {
    children: Snippet;
    surface?: 'filled' | 'outline';
  } = $props();
</script>

<!-- 参数、进度和结果共用一张卡片，分段用内缩细线分隔。 -->
<div class="tool-detail-card overflow-hidden {surface === 'outline'
  ? 'rounded-xl border border-border-subtle bg-transparent'
  : AGENT_EVENT_DETAIL_SURFACE_CLASS}">
  {@render children()}
</div>

<style>
  /* 分段由调用方按条件渲染，用相邻兄弟选择器绘制分隔线，避免各分段自行判断是否首段。 */
  .tool-detail-card > :global(* + *) {
    position: relative;
  }

  .tool-detail-card > :global(* + *)::before {
    content: '';
    position: absolute;
    inset-inline: 0.75rem;
    top: 0;
    height: 1px;
    background: var(--color-chat-event-detail-divider);
    pointer-events: none;
  }
</style>

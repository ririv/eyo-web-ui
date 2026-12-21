<script lang="ts">
  import type { Snippet } from 'svelte';

  /** 输入栏与悬在其上方的任务轨道作为一个整体出现和切换，两者互不感知。 */
  let { track, composer }: { track?: Snippet; composer: Snippet } = $props();
</script>

<div class="relative isolate w-full">
  {#if track}
    <!-- 零高度锚点：任务轨道锚在锚点上沿之外，与输入栏保留固定间距，不占用布局高度。 -->
    <!-- 独立层级限制轨道内部的 z-index，避免其胶囊或面板盖住输入栏菜单。 -->
    <div class="relative -top-2 z-0 h-0">
      {@render track()}
    </div>
  {/if}
  <!-- 输入栏及其本地浮层整体高于任务轨道，不改变锚定方式或引入 Portal。 -->
  <div class="relative z-10">
    {@render composer()}
  </div>
</div>

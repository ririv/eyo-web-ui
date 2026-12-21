<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { DialogSurface, useMediaQuery } from '@ririv/shared-kit-svelte';
  import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';
  import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
  import * as m from '$lib/paraglide/messages.js';

  let { isOpen = true, title, onClose, onAfterClose, kind = 'form', children }: {
    isOpen?: boolean;
    title: string;
    onClose: () => void;
    onAfterClose?: () => void;
    /** 目录浏览自带固定工具栏与内部滚动，并需要更宽的路径栏。 */
    kind?: 'form' | 'directory';
    children: Snippet;
  } = $props();
  const contentLayout = $derived(kind === 'directory' ? 'contained' : 'scroll');
  const viewport = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);
  let wide = $state(untrack(() => viewport.matches));
  // 退场途中跨过断点也保留原来的浮层，直到该浮层完成动画。
  $effect.pre(() => { if (isOpen) wide = viewport.matches; });
</script>

{#if wide}
  <DialogSurface {isOpen} {title} {onClose} {onAfterClose} {contentLayout} size={kind === 'directory' ? 'wide' : 'standard'} closeLabel={m.common_close()}>
    <!-- 内容外缘对齐右上角关闭按钮的外缘。 -->
    <div class="px-[var(--dialog-control-edge)] pt-2 pb-4 {kind === 'directory' ? 'flex min-h-0 flex-col' : ''}">
      {@render children()}
    </div>
  </DialogSurface>
{:else}
  <BottomSheet {isOpen} label={title} {onClose} {onAfterClose} {contentLayout}>
    {@render children()}
  </BottomSheet>
{/if}

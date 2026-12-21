<script lang="ts" generics="T extends object">
  import type { Snippet } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fly } from 'svelte/transition';
  import { modalFocus } from '@ririv/shared-kit';
  import { useDismissLayer } from '@ririv/shared-kit-svelte';

  let { item, split, label, onClose, onEscape = onClose, children }: {
    item: T | null;
    split: boolean;
    label: (item: T) => string;
    onClose: () => void;
    onEscape?: () => void;
    children: Snippet<[T]>;
  } = $props();

  // 换标签、加载完成都还在同一层，不要为插件内容的更新反复推送返回哨兵。
  const covered = $derived(!split && item !== null);
  useDismissLayer(() => covered, () => onClose());

  function focusWhileCovered(node: HTMLElement) {
    $effect(() => {
      if (split) return;
      const lease = modalFocus(node, () => onEscape());
      return lease.destroy;
    });
  }
</script>

<!-- 保留离场前的内容直到滑出完成；不要在关闭时先清空插件画布。 -->
{#each item ? [item] : [] as visible (0)}
  <div
    use:focusWhileCovered
    role={split ? 'complementary' : 'dialog'}
    aria-modal={split ? undefined : true}
    aria-label={label(visible)}
    class="flex min-h-0 min-w-0 flex-col overflow-hidden bg-bg-primary
      pt-(--app-safe-area-top) pr-(--app-safe-area-right) pb-(--app-safe-area-bottom)
      {split ? 'relative z-10 w-1/2 shrink-0 border-l border-border-primary'
             : 'fixed inset-0 z-[100] pl-(--app-safe-area-left)'}"
    transition:fly={{ x: '100%', opacity: 1, duration: split || prefersReducedMotion.current ? 0 : 230, easing: cubicOut }}
  >
    {@render children(visible)}
  </div>
{/each}

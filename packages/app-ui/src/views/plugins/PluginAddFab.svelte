<script lang="ts">
  import { Plus } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { usePluginPageFloating } from './pluginPageFloating';

  let { onAdd, disabled = false }: {
    onAdd: () => void;
    disabled?: boolean;
  } = $props();

  const floating = usePluginPageFloating();
  let hidden = $state(false);

  $effect(() => floating?.show(fab));

  $effect(() => {
    const scroller = floating?.scroller;
    if (!scroller) return;
    let last = scroller.scrollTop;
    const onScroll = () => {
      const top = scroller.scrollTop;
      // Safari 回弹时位置会越界再弹回，忽略这段，避免按钮来回闪。
      if (top < 0 || top > scroller.scrollHeight - scroller.clientHeight) return;
      const delta = top - last;
      if (top === 0) hidden = false;
      if (Math.abs(delta) < 8) return;
      hidden = delta > 0;
      last = top;
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  });

</script>

{#snippet fab()}
  <button
    type="button"
    {disabled}
    class="pointer-events-auto inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full pr-4 pl-3.5 text-sm font-semibold transition-[translate,opacity] duration-200 ease-out disabled:pointer-events-none disabled:opacity-50 border border-accent/35 bg-accent/18 text-accent shadow-lg backdrop-blur-md hover:bg-accent/28 {hidden ? 'pointer-events-none! translate-y-[calc(100%+1.5rem)] opacity-0' : ''}"
    onclick={onAdd}
  >
    <Plus size={18} aria-hidden="true" />
    <span>{m.plugins_add()}</span>
  </button>
{/snippet}

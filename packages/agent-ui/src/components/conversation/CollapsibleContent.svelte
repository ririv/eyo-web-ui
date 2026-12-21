<script lang="ts" module>
  const DISCLOSE_DURATION_MS = 180;
  const DISCLOSE_EASING = 'cubic-bezier(0.215, 0.61, 0.355, 1)';
  const COLLAPSED_STYLE = 'height: 0; overflow: hidden; margin-block: 0; padding-block: 0;';

  /**
   * 展开/收起只动画「视口内可见」的那一段高度。
   * 内容可能有几千像素高，若在固定时长里动画全部高度，可见区域会在一两帧内被扫过，看起来就是生硬的跳变，
   * 同时每帧都要对整段长内容重排。视口外的部分在动画开始/结束时一次性出现或消失，用户看不到这次跳变。
   * 不叠加 opacity：对长内容做透明度动画会让 WebKit 重建合成层，首帧额外卡顿约 25ms。
   */
  function discloseKeyframes(node: HTMLElement): Keyframe[] | null {
    const rect = node.getBoundingClientRect();
    const visibleHeight = Math.min(rect.height, Math.max(0, window.innerHeight - rect.top));
    if (visibleHeight <= 0) return null;

    const style = getComputedStyle(node);
    return [
      {
        height: '0px',
        paddingTop: '0px',
        paddingBottom: '0px',
        marginTop: '0px',
        marginBottom: '0px',
      },
      {
        height: `${visibleHeight}px`,
        paddingTop: style.paddingTop,
        paddingBottom: style.paddingBottom,
        marginTop: style.marginTop,
        marginBottom: style.marginBottom,
      },
    ];
  }
</script>

<script lang="ts">
  import { onDestroy, tick, untrack, type Snippet } from 'svelte';

  let {
    open,
    children,
    leading,
    class: className = '',
    contentClass = '',
  }: {
    open: boolean;
    children: Snippet;
    leading?: Snippet;
    class?: string;
    contentClass?: string;
  } = $props();

  let node = $state<HTMLElement>();
  // 首次展开前不挂载；展开过后保持挂载，避免每次同步重建整段内容。
  let mounted = $state(untrack(() => open));
  // 收起时只把高度裁成 0 并设为 inert，而不是 display: none：保留已有排版，再次展开无需重新排版整段长内容。
  let collapsed = $state(untrack(() => !open));
  // 切换 inert 会触发整棵子树样式重算（WebKit 下长内容约 30ms），所以放到动画结束后再切换，不占用动画首帧。
  let interactive = $state(untrack(() => open));
  let previousOpen = untrack(() => open);
  let animation: Animation | null = null;
  onDestroy(() => animation?.cancel());

  $effect(() => {
    const next = open;
    if (next === previousOpen) return;
    previousOpen = next;
    untrack(() => void disclose(next));
  });

  function settle(next: boolean) {
    collapsed = !next;
    interactive = next;
  }

  async function disclose(next: boolean) {
    animation?.cancel();
    animation = null;
    if (next) {
      mounted = true;
      collapsed = false;
      await tick();
    }
    if (!node || previousOpen !== next) return;

    const keyframes = discloseKeyframes(node);
    if (!keyframes || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      settle(next);
      return;
    }

    const target = node;
    target.style.overflow = 'hidden';
    const current = target.animate(next ? keyframes : [...keyframes].reverse(), {
      duration: DISCLOSE_DURATION_MS,
      easing: DISCLOSE_EASING,
    });
    animation = current;
    current.finished
      .then(() => {
        if (animation !== current) return;
        animation = null;
        target.style.overflow = '';
        settle(next);
      })
      .catch(() => {
        // 动画被新的展开/收起取消，由新的动画接管状态。
      });
  }
</script>

{#if mounted}
  <div
    bind:this={node}
    class={className}
    style={collapsed ? COLLAPSED_STYLE : undefined}
    inert={!interactive}
  >
    {@render leading?.()}
    <div class={contentClass}>
      {@render children()}
    </div>
  </div>
{/if}

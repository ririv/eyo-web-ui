<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade } from 'svelte/transition';
  import AgentTurnRunningIndicator from '../turn/AgentTurnRunningIndicator.svelte';
  import AgentTurnFooterControls from './AgentTurnFooterControls.svelte';
  import type { AgentTurnFooterState } from './agentTurnFooter.js';

  let { state, spacing }: {
    state: AgentTurnFooterState;
    spacing: 'none' | 'existing' | 'opening';
  } = $props();

  const duration = $derived(prefersReducedMotion.current ? 0 : 160);

  function rowMotion(_node: HTMLElement) {
    return {
      // 历史页脚不做入场；只有尚无完成控件的运行槽需要展开、收起。
      duration: state.type === 'completed' ? 0 : duration,
      easing: cubicOut,
      css: (t: number) => {
        const layout = Math.min(t / 0.75, 1);
        const opacity = Math.max((t - 0.75) / 0.25, 0);
        return `grid-template-rows:${layout}fr;opacity:${opacity};`;
      },
    };
  }

  function spaceMotion(node: HTMLElement, running: boolean) {
    const height = node.getBoundingClientRect().height;
    return { duration: running ? duration : 0, css: (t: number) => `height:${height * t}px` };
  }
</script>

{#if state.type !== 'hidden'}
  <!-- 高度过渡只处理本轮底栏的显隐，不能让离开的会话在 DOM 中继续等待。 -->
  <div class="chat-agent-turn-footer w-full" transition:rowMotion>
    <div class="min-h-0 overflow-clip">
      {#if spacing === 'opening'}
        <!-- 首条输出只展开留白；已经进场的运行指示不会重新挂载。 -->
        <div aria-hidden="true" class="chat-agent-turn-running-spacer" in:spaceMotion={state.type === 'running'}></div>
      {:else if spacing === 'existing'}
        <div aria-hidden="true" class="chat-agent-turn-running-spacer"></div>
      {/if}
      <!-- 两层占同一个格子，交叉淡化时不把彼此推开。 -->
      <div class="chat-agent-turn-footer-slot">
        {#if state.type === 'running'}
          <div class="chat-agent-turn-footer-layer w-full" transition:fade={{ duration }}>
            <AgentTurnRunningIndicator status={state.status} />
          </div>
        {:else}
          <div class="chat-agent-turn-footer-layer w-full" transition:fade={{ duration }}>
            <AgentTurnFooterControls
              copyText={state.footer.copyText}
              completedAtMs={state.footer.completedAtMs}
              durationMs={state.showDuration ? state.footer.durationMs : null}
              keepVisible={state.keepControlsVisible}
            />
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .chat-agent-turn-footer {
    display: grid;
    grid-template-rows: 1fr;
  }

  .chat-agent-turn-footer-slot {
    display: grid;
    min-block-size: var(--chat-body-line-height);
  }

  .chat-agent-turn-footer-layer {
    grid-area: 1 / 1;
    align-self: center;
    min-inline-size: 0;
  }
</style>

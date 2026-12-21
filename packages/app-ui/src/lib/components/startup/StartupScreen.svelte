<script lang="ts" module>
  import { cubicOut } from 'svelte/easing';
  import type { TransitionConfig } from 'svelte/transition';
  import { motionDurationMs } from '$lib/navigation/viewTransition';

  export type StartupScreenState =
    | { type: 'loading'; message: string }
    | { type: 'failed'; retry: 'idle' | 'pending' | 'failed'; onRetry: () => void }
    | { type: 'frontendFailed'; onRetry: () => void };

  /** 离场：淡出并轻微放大，像是镜头推进到主界面，而不是直接被替换。 */
  export function startupLeave(_node: Element): TransitionConfig {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return {
      duration: reduced ? 0 : motionDurationMs('--motion-slow') * 1.5,
      easing: cubicOut,
      css: (t) => `opacity: ${t}; transform: scale(${1.04 - 0.04 * t});`,
    };
  }
</script>

<script lang="ts">
  import { RunningIcon } from '@ririv/agent-ui';
  import { Button } from '@ririv/shared-kit-svelte';
  import { CircleAlert, RotateCw } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import * as m from '$lib/paraglide/messages.js';
  import CapabilityCloud from './CapabilityCloud.svelte';

  let { state, visual }: { state: StartupScreenState; visual?: Snippet<[Snippet]> } = $props();

  const labels = $derived([
    m.startup_cloud_write_email(),
    m.startup_cloud_meeting_notes(),
    m.startup_cloud_analyze_data(),
    m.startup_cloud_write_report(),
    m.startup_cloud_make_slides(),
    m.startup_cloud_research(),
    m.startup_cloud_translate(),
    m.startup_cloud_organize_files(),
    m.startup_cloud_plan_schedule(),
    m.startup_cloud_polish_writing(),
    m.startup_cloud_build_page(),
    m.startup_cloud_automate(),
  ]);
</script>

{#snippet builtInVisual()}
  <div class="startup-cloud flex size-full items-center justify-center">
    <CapabilityCloud {labels} tone="neutral" />
  </div>
{/snippet}

<!-- 主题可能尚未就绪，这里沿用启动阶段的固定配色 -->
<div
  class="relative isolate flex min-h-0 min-w-0 flex-1 overflow-hidden bg-surface-muted"
  data-startup-screen
>
  <!-- 视觉层铺满启动画面，状态作为独立上层，不改变视觉层的尺寸或生命周期。 -->
  <div class="absolute inset-0 z-0" data-startup-visual>
    {#if visual}
      {@render visual(builtInVisual)}
    {:else}
      {@render builtInVisual()}
    {/if}
  </div>
  <!-- 状态层的空白和加载提示不拦截背景交互；只有重试按钮接收点击。 -->
  <div
    class="startup-status pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center"
    data-startup-status
    data-startup-phase={state.type}
  >
    <div
      class="startup-status-line relative z-0 flex min-h-11 w-fit max-w-full items-center justify-center gap-1 text-xs text-text-primary"
      data-startup-status-line
    >
      {#if state.type === 'loading'}
        <p class="flex min-w-0 items-center gap-2" role="status">
          <RunningIcon size={12} />
          {state.message}
        </p>
      {:else}
        {@const retryPending = state.type === 'failed' && state.retry === 'pending'}
        {@const failureMessage = state.type === 'frontendFailed' ? m.connection_frontend_startup_failed()
          : state.retry === 'failed'
          ? m.connection_backend_startup_retry_failed()
          : m.connection_backend_startup_failed()}
        <p class="sr-only" role="alert">{failureMessage}</p>
        <Button
          class="pointer-events-auto min-h-11 min-w-11 max-w-full px-2! font-normal! text-inherit! hover:bg-transparent! focus-visible:ring-2 focus-visible:ring-inset"
          variant="subtle"
          size="sm"
          title={m.connection_backend_startup_retry()}
          disabled={retryPending}
          onclick={state.onRetry}
        >
          <CircleAlert class="shrink-0 opacity-60" size={12} aria-hidden="true" />
          <span class="min-w-0" aria-hidden="true">{failureMessage}</span>
          <span class="flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
            {#if retryPending}
              <RunningIcon size={14} />
            {:else}
              <RotateCw size={14} />
            {/if}
          </span>
          <span class="sr-only">{m.connection_backend_startup_retry()}</span>
        </Button>
      {/if}
    </div>
  </div>
</div>

<style>
  .startup-status {
    padding: 0
      calc(1.5rem + var(--app-safe-area-right, 0px))
      calc(1.5rem + var(--app-safe-area-bottom, 0px))
      calc(1.5rem + var(--app-safe-area-left, 0px));
  }

  .startup-status-line {
    text-shadow: 0 0 2px rgb(255 255 255 / 64%), 0 1px 5px rgb(255 255 255 / 35%);
  }

  /* 柔化只作用于文字背后；蒙版渐隐到原画面，前景文字不参与模糊。 */
  .startup-status-line::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset-inline: -0.5rem;
    inset-block: 0.25rem;
    -webkit-mask-image: radial-gradient(ellipse closest-side, black 50%, transparent);
    mask-image: radial-gradient(ellipse closest-side, black 50%, transparent);
    -webkit-backdrop-filter: blur(7px);
    backdrop-filter: blur(7px);
    pointer-events: none;
  }

  :global(.dark) .startup-status-line {
    text-shadow: 0 0 2px rgb(0 0 0 / 72%), 0 1px 5px rgb(0 0 0 / 50%);
  }

  .startup-cloud {
    animation: startup-cloud-in 500ms cubic-bezier(0.23, 1, 0.32, 1) backwards;
  }

  @keyframes startup-cloud-in {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .startup-cloud {
      animation-duration: 1ms;
    }
  }
</style>

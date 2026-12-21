<script lang="ts">
  import { type Snippet } from 'svelte';
  import { spring } from 'svelte/motion';
  import { drag } from '@ririv/shared-kit';

  // 接收 Props
  let {
    onAction,
    actionSnippet, // 使用 Snippet 替代原来的 actionIcon
    actionColorClass = 'bg-danger hover:bg-danger/90 text-white',
    disabled = false,
    children,
  } = $props<{
    onAction: () => void;
    actionSnippet?: Snippet; // 定义为代码片段
    actionColorClass?: string;
    disabled?: boolean;
    children: Snippet;
  }>();

  let startOffset = 0;
  let currentX = spring(0, { stiffness: 0.2, damping: 0.8 });

  const ACTION_WIDTH = 60;

  function handleDragStart() {
    startOffset = $currentX || 0;
  }

  function handleDragMove({ deltaX }: { deltaX: number }) {
    let target = startOffset + deltaX;

    if (target > 0) {
      target = 0;
    } else if (target < -ACTION_WIDTH) {
      const extra = target + ACTION_WIDTH;
      target = -ACTION_WIDTH + extra * 0.4;
    }

    currentX.set(target, { hard: true });
  }

  function handleDragEnd({ deltaX }: { deltaX: number }) {
    const threshold = -ACTION_WIDTH / 2;
    const finalPos = startOffset + deltaX;

    if (finalPos < threshold) {
      currentX.set(-ACTION_WIDTH);
    } else {
      currentX.set(0);
    }
  }

  export function reset() {
    currentX.set(0);
  }

  function handleContentClick(e: MouseEvent) {
    if ($currentX < -10) {
      e.preventDefault();
      e.stopPropagation();
      reset();
    }
  }
</script>

<div class="swipe-container relative w-full touch-pan-y overflow-hidden bg-inherit">
  <!-- Background Action -->
  {#if !disabled}
    <div
      class="absolute top-0 right-0 bottom-0 z-0 flex w-[60px] items-center justify-center text-white select-none"
      style="background-color: #ef4444;"
    >
      <button
        class="flex h-full w-full cursor-pointer items-center justify-center"
        onclick={(e) => {
          e.stopPropagation();
          onAction();
          reset();
        }}
      >
        {#if actionSnippet}
          {@render actionSnippet()}
        {/if}
      </button>
    </div>
  {/if}

  <!-- Foreground Content -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <div
    class="relative z-10 h-full w-full bg-inherit"
    class:select-none={$currentX < -5}
    style="transform: translateX({$currentX}px);"
    use:drag={{
      enabled: !disabled,
      axis: 'x',
      pointerTypes: ['touch', 'pen'],
      onStart: handleDragStart,
      onMove: handleDragMove,
      onEnd: handleDragEnd,
      onCancel: reset,
    }}
    onclick={handleContentClick}
  >
    {@render children()}
  </div>
</div>

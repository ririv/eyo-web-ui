<script lang="ts">
  import type { Snippet } from 'svelte';
  import { createLongPressClickGuard, longPress } from '@ririv/shared-kit';
  import { Tooltip } from '@ririv/shared-kit-svelte';
  import { interactionActionIconUrls, SvgIcon, type InteractionActionIcon } from '@ririv/icons';

  /** primary 是唯一的主操作；secondary 是其余可选决定；quiet 用于拒绝和取消。 */
  let {
    variant,
    icon,
    title,
    disabled = false,
    preview,
    onclick,
    children,
  }: {
    variant: 'primary' | 'secondary' | 'quiet';
    icon: InteractionActionIcon;
    title?: string;
    disabled?: boolean;
    preview?: Snippet;
    onclick: () => void;
    children: Snippet;
  } = $props();

  const previewId = $props.id();
  const clickGuard = createLongPressClickGuard();
  let button = $state<HTMLButtonElement>();
  let previewOpen = $state(false);
  function beginPointerActivation(event: PointerEvent) {
    if (disabled || !event.isPrimary || event.button !== 0) return;
    // 新的一次按压是独立操作，不能被上一轮未收到的 click 吞掉。
    clickGuard.shouldSuppress();
  }

  function beginKeyActivation(event: KeyboardEvent) {
    if (disabled || (event.key !== 'Enter' && event.key !== ' ')) return;
    clickGuard.shouldSuppress();
  }

  function handleClick(event: MouseEvent) {
    if (clickGuard.shouldSuppress()) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onclick();
  }

  const VARIANT_CLASS = {
    primary: 'bg-accent font-semibold text-primary-button-foreground enabled:hover:bg-accent-hover',
    secondary:
      'bg-surface-inset font-medium text-text-primary enabled:hover:bg-surface-active',
    quiet:
      'bg-transparent font-medium text-text-secondary enabled:hover:bg-surface-hover',
  } as const;
</script>

<button
  type="button"
  bind:this={button}
  class="min-w-0 rounded-xl px-3 py-2.5 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50 motion-reduce:transition-none {VARIANT_CLASS[variant]}"
  {title}
  {disabled}
  aria-describedby={previewOpen && preview ? previewId : undefined}
  onpointerdown={beginPointerActivation}
  onkeydown={beginKeyActivation}
  onclick={handleClick}
  use:longPress={{
    enabled: !!preview && !disabled,
    pointerTypes: ['touch', 'pen', 'mouse'],
    onLongPress: () => {
      clickGuard.arm();
      previewOpen = true;
    },
  }}
>
  <span class="flex min-w-0 items-center justify-center gap-2">
    <SvgIcon src={interactionActionIconUrls[icon]} size={16} />
    {@render children()}
  </span>
</button>

{#if previewOpen && preview && button && !disabled}
  <Tooltip
    anchored={{ anchor: button, id: previewId, onDismiss: () => (previewOpen = false) }}
    popup={preview}
  />
{/if}

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { createLongPressClickGuard, drag, longPress, type DragOptions, type LongPressDetail } from '@ririv/shared-kit';
  import { Tooltip } from '@ririv/shared-kit-svelte';
  import {
    APP_INTERACTIVE_RADIUS_CLASS,
    APP_INTERACTIVE_TRANSITION_CLASS,
    APP_INTERACTIVE_SELECTED_CLASS,
    APP_INTERACTIVE_IDLE_CLASS,
  } from '$lib/styles/appControls';
  import { SIDEBAR_LEADING_SLOT_CLASS, SIDEBAR_LEADING_TEXT_GAP_CLASS } from './sidebarTaskStyles';

  let {
    label,
    description,
    hint,
    expanded,
    selected = false,
    running = false,
    leading,
    children,
    trailing,
    onclick,
    onLongPress,
    referenceDragOptions,
  }: {
    label: string;
    description?: string;
    hint?: Snippet;
    expanded?: boolean;
    selected?: boolean;
    running?: boolean;
    leading?: Snippet;
    children: Snippet;
    trailing?: Snippet;
    onclick: () => void;
    onLongPress?: (detail: LongPressDetail) => void;
    referenceDragOptions?: DragOptions;
  } = $props();
  const descriptionId = $props.id();
  const hintId = `${descriptionId}-hint`;
  const longPressClick = createLongPressClickGuard();
  let rowElement = $state<HTMLDivElement>();
  type HintState =
    | { type: 'hidden' }
    | { type: 'pointer' | 'keyboard'; anchor: HTMLElement };
  let hintState = $state<HintState>({ type: 'hidden' });

  function dismissHint() {
    hintState = { type: 'hidden' };
  }

  function handleHintPointerOver(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (!hint || event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
    const anchor = event.target.closest<HTMLElement>('[data-sidebar-hint-trigger]');
    if (!anchor || !event.currentTarget.contains(anchor)) return;
    if (hintState.type !== 'pointer' || hintState.anchor !== anchor) hintState = { type: 'pointer', anchor };
  }

  function handleHintPointerOut(event: PointerEvent) {
    if (hintState.type !== 'pointer' || !(event.target instanceof Node) ||
        !hintState.anchor.contains(event.target)) return;
    if (event.relatedTarget instanceof Node && hintState.anchor.contains(event.relatedTarget)) return;
    dismissHint();
  }

  function handleHintFocus(event: FocusEvent & { currentTarget: HTMLButtonElement }) {
    if (hint && event.currentTarget.matches(':focus-visible')) {
      hintState = { type: 'keyboard', anchor: event.currentTarget };
    }
  }

  function handleClick(event: MouseEvent) {
    dismissHint();
    // 只拦长按松手补发的点击；键盘或辅助技术的点击仍可用。
    if (longPressClick.shouldSuppress() && event.detail !== 0) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onclick();
  }
</script>

<div
  bind:this={rowElement}
  data-sidebar-row
  class={`group/sidebar-row relative flex h-8 w-full min-w-0 items-center overflow-hidden ${APP_INTERACTIVE_RADIUS_CLASS} ${APP_INTERACTIVE_TRANSITION_CLASS} ${selected ? APP_INTERACTIVE_SELECTED_CLASS : APP_INTERACTIVE_IDLE_CLASS}`}
>
  {#if running}
    <div
      class="animate-seamless-shimmer pointer-events-none absolute inset-0 opacity-[0.45] dark:opacity-[0.25]"
      style="background-image: linear-gradient(90deg, transparent 0%, transparent 35%, color-mix(in srgb, var(--color-accent), transparent 40%) 50%, transparent 65%, transparent 100%); background-size: 300% 100%;"
    ></div>
  {/if}
  <button
    type="button"
    aria-label={label}
    aria-describedby={hint && hintState.type !== 'hidden' ? hintId : description ? descriptionId : undefined}
    aria-expanded={expanded}
    data-conversation-drag-source={referenceDragOptions ? '' : undefined}
    class="relative flex h-full min-w-0 flex-1 items-center text-left text-sm"
    class:cursor-grab={referenceDragOptions !== undefined}
    class:touch-pan-y={referenceDragOptions !== undefined}
    onclick={handleClick}
    onpointerover={hint ? handleHintPointerOver : undefined}
    onpointerout={hint ? handleHintPointerOut : undefined}
    onfocus={hint ? handleHintFocus : undefined}
    onblur={dismissHint}
    onpointerdown={() => { longPressClick.shouldSuppress(); }}
    use:drag={referenceDragOptions ?? { enabled: false }}
    use:longPress={{
      enabled: onLongPress !== undefined,
      // 行尾可能有独立按钮；阴影覆盖整行，但主按钮仍是唯一的长按入口。
      feedbackTarget: rowElement,
      onLongPress: (detail) => {
        if (detail.source === 'press') longPressClick.arm();
        onLongPress?.(detail);
      },
    }}
  >
    <span class={SIDEBAR_LEADING_SLOT_CLASS}>{@render leading?.()}</span>
    <span class="{SIDEBAR_LEADING_TEXT_GAP_CLASS} min-w-0 flex-1 overflow-hidden whitespace-nowrap">{@render children()}</span>
    {#if description}<span id={descriptionId} class="sr-only">{description}</span>{/if}
  </button>
  {#if trailing}<div class="relative flex shrink-0 items-center gap-0.5">
      {@render trailing()}
    </div>{/if}
</div>

{#if hint && hintState.type !== 'hidden'}
  <Tooltip popup={hint} anchored={{ anchor: hintState.anchor, id: hintId, onDismiss: dismissHint }} />
{/if}

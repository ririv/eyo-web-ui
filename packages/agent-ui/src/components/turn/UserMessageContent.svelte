<script lang="ts">
  import { type Snippet } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade } from 'svelte/transition';
  import {
    safeErrorKind,
    longPress,
    createLongPressClickGuard,
    writeClipboardText,
  } from '@ririv/shared-kit';
  import { Pencil } from '@lucide/svelte';
  import CopyButton from '../ui/CopyButton.svelte';
  import MessageActionMenu from './MessageActionMenu.svelte';
  import MessageTextSelection from './MessageTextSelection.svelte';
  import { fullMessageTextRange } from './messageTextRange.js';
  import * as m from '../../paraglide/messages.js';
  import {
    CHAT_ATTENTION_STRONG_RING_CLASS,
    CHAT_ATTENTION_TEXT_CLASS,
  } from '../../styles/chatAttention.js';
  import {
    USER_MESSAGE_BUBBLE_CLASS,
    USER_MESSAGE_BUBBLE_WIDTH_CLASS,
  } from '../../styles/userMessageBubble.js';

  let {
    copyText,
    timeMs = null,
    onEdit,
    isEditing = false,
    children,
  }: {
    copyText: string;
    timeMs?: number | null;
    onEdit?: (bubble: HTMLElement) => void;
    isEditing?: boolean;
    children: Snippet;
  } = $props();

  type MessageInteraction =
    | { type: 'closed' }
    | { type: 'open'; placement: 'top' | 'bottom' }
    | { type: 'closing'; placement: 'top' | 'bottom'; next: 'closed' | 'selecting' }
    | { type: 'selecting'; range: Range };
  let interaction = $state<MessageInteraction>({ type: 'closed' });
  let messageElement = $state<HTMLDivElement | null>(null);
  let menuOutline: HTMLSpanElement | undefined = $state();
  let editingStatusWidth = $state(0);
  const clickGuard = createLongPressClickGuard();
  const menuVisible = $derived(interaction.type === 'open' || interaction.type === 'closing');

  const messageTime = $derived(formatMessageTime(timeMs));
  const messageMenuTime = $derived(formatMessageTimeTitle(timeMs) || messageTime);

  function formatMessageTime(value: number | null) {
    if (!value) return null;
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  }

  function formatMessageTimeTitle(value: number | null) {
    if (!value) return '';
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(value));
  }

  function chooseActionMenuPlacement(anchor: HTMLElement | null) {
    if (!anchor || typeof window === 'undefined') return 'top';
    const rect = anchor.getBoundingClientRect();
    const anchorCenterY = rect.top + rect.height / 2;
    return anchorCenterY < window.innerHeight / 2 ? 'bottom' : 'top';
  }

  function closeActionMenu(next: 'closed' | 'selecting' = 'closed') {
    if (interaction.type === 'open') {
      interaction = { type: 'closing', placement: interaction.placement, next };
    }
  }

  function finishClosingActionMenu() {
    if (interaction.type !== 'closing') return;
    const range = interaction.next === 'selecting' && messageElement
      ? fullMessageTextRange(messageElement)
      : null;
    interaction = range ? { type: 'selecting', range } : { type: 'closed' };
  }

  function updateMenuOutline(visibility: number) {
    if (menuOutline) menuOutline.style.opacity = String(visibility);
  }

  function handleLongPress() {
    if (interaction.type !== 'closed') return;
    // 长按抬手后浏览器仍会补发一次 click，不拦掉会立刻穿透到气泡下层。
    clickGuard.arm();
    interaction = { type: 'open', placement: chooseActionMenuPlacement(messageElement) };
  }

  function handleUserClickCapture(event: MouseEvent) {
    const suppress = clickGuard.shouldSuppress();
    if (!suppress || interaction.type === 'selecting') return;
    event.preventDefault();
    event.stopPropagation();
  }

  function editMessage() {
    if (messageElement) onEdit?.(messageElement);
  }

  async function copyMessage() {
    if (!copyText) return;
    try {
      await writeClipboardText(copyText);
    } catch (error) {
      console.error('Copy failed:', safeErrorKind(error));
    }
  }
</script>

<div class="flex w-full justify-end">
  <div class="group flex flex-col items-end {USER_MESSAGE_BUBBLE_WIDTH_CLASS}">
    <div class="relative flex max-w-full min-w-0 flex-col items-end">
      <div class="relative max-w-full min-w-0">
        <div
          bind:this={messageElement}
          class="relative flex-1 {USER_MESSAGE_BUBBLE_CLASS}"
          role="group"
          use:longPress={{
            // 编辑选区时不要重新触发消息菜单。
            enabled: interaction.type !== 'selecting' && Boolean(copyText || onEdit),
            // 应用菜单只由触摸或触控笔长按打开；桌面右键仍交给浏览器。
            contextMenu: 'long-press-only',
            onLongPress: handleLongPress,
          }}
          onclickcapture={handleUserClickCapture}
          data-history-edit-target={isEditing ? 'true' : undefined}
        >
          {@render children()}
          {#if menuVisible}
            <span
              bind:this={menuOutline}
              aria-hidden="true"
              data-message-menu-outline
              class="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-border-strong ring-inset"
              style:opacity="0"
            ></span>
          {/if}
        </div>
        {#if interaction.type === 'selecting' && messageElement}
          <MessageTextSelection
            bubble={messageElement}
            initialRange={interaction.range}
            onClose={() => { interaction = { type: 'closed' }; }}
          />
        {/if}
        {#if isEditing}
          <div
            class="editing-message-adornment pointer-events-none absolute inset-0"
            style={`--editing-status-width: ${editingStatusWidth}px`}
            transition:fade={{ duration: prefersReducedMotion.current ? 0 : 180 }}
          >
            <div
              class="editing-message-outline absolute inset-0 rounded-2xl ring-inset {CHAT_ATTENTION_STRONG_RING_CLASS}"
              aria-hidden="true"
            ></div>
            <div
              bind:clientWidth={editingStatusWidth}
              class="editing-message-status absolute top-0 right-3 z-10 flex -translate-y-1/2 items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap {CHAT_ATTENTION_TEXT_CLASS}"
              role="status"
              aria-label={m.chat_editing_message()}
            >
              <Pencil size={12} />
              <span class="editing-message-status-label">{m.chat_editing_message()}</span>
            </div>
          </div>
        {/if}
      </div>
      <!--
        操作条只在能悬停的设备上出现，触摸设备通过长按菜单操作消息。
        判断使用 can-hover 而不是屏幕断点，避免把屏幕宽度误当成输入方式。
        混合设备上，长按菜单直到退场完成才还原操作条；原位留白不变。
      -->
      <div
        data-message-inline-actions
        class="mt-1 hidden min-h-7 can-hover:block"
        class:invisible={menuVisible}
        inert={menuVisible}
      >
        <div
          class="transition-opacity duration-200 {isEditing
            ? 'can-hover:opacity-100'
            : 'can-hover:opacity-0 can-hover:group-hover:opacity-100 can-hover:focus-within:opacity-100'}"
        >
          <div class="flex min-h-7 items-center gap-1">
            {#if copyText}<CopyButton content={copyText} />{/if}
            {#if onEdit}
              <button
                type="button"
                class="flex items-center justify-center rounded-lg p-1.5 text-text-muted transition-colors hover:bg-surface-hover hover:text-warning"
                title={isEditing ? m.common_cancel() : m.common_edit()}
                onclick={editMessage}
              >
                <Pencil size={14} />
              </button>
            {/if}
            {#if messageTime}
              <span
                class="chat-caption-text font-medium text-text-muted select-none"
                title={formatMessageTimeTitle(timeMs)}
              >
                {messageTime}
              </span>
            {/if}
          </div>
        </div>
      </div>
      <MessageActionMenu
        open={interaction.type === 'open'}
        triggerElement={messageElement ?? undefined}
        placement={interaction.type === 'open' || interaction.type === 'closing'
          ? interaction.placement
          : undefined}
        editLabel={isEditing ? m.common_cancel() : undefined}
        timeText={messageMenuTime}
        onCopy={copyText ? copyMessage : undefined}
        onSelectText={copyText ? () => closeActionMenu('selecting') : undefined}
        onEdit={onEdit ? editMessage : undefined}
        onClose={closeActionMenu}
        onClosed={finishClosingActionMenu}
        onVisibilityProgress={updateMenuOutline}
      />
    </div>
  </div>
</div>

<style>
  .editing-message-adornment {
    container: editing-message-adornment / inline-size;
  }

  .editing-message-outline {
    --editing-status-right: 0.75rem;
    --editing-status-gap: 0.25rem;

    /* 按状态标签的实际宽度从顶部描边中裁出缺口，而不是靠标签背景遮挡。 */
    clip-path: polygon(
      0 0,
      max(
          0px,
          calc(
            100% - var(--editing-status-right) - var(--editing-status-width) -
              var(--editing-status-gap)
          )
        )
        0,
      max(
          0px,
          calc(
            100% - var(--editing-status-right) - var(--editing-status-width) -
              var(--editing-status-gap)
          )
        )
        4px,
      calc(100% - var(--editing-status-right) + var(--editing-status-gap)) 4px,
      calc(100% - var(--editing-status-right) + var(--editing-status-gap)) 0,
      100% 0,
      100% 100%,
      0 100%
    );
  }

  .editing-message-status {
    background-color: rgb(from var(--color-user-message-background) r g b);
  }

  @container editing-message-adornment (max-width: 5.5rem) {
    .editing-message-status {
      gap: 0;
    }

    .editing-message-status-label {
      display: none;
    }
  }
</style>

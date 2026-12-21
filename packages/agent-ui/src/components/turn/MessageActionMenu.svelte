<script lang="ts">
  import { Copy, Pencil, TextCursor } from '@lucide/svelte';
  import { ActionMenu, type ActionMenuItem } from '@ririv/shared-kit-svelte';
  import * as m from '../../paraglide/messages.js';

  let {
    open,
    triggerElement,
    placement = 'top',
    editLabel,
    timeText = null,
    onCopy,
    onSelectText,
    onEdit,
    onClose,
    onClosed,
    onVisibilityProgress,
  }: {
    open: boolean;
    triggerElement: HTMLElement | undefined;
    placement?: 'top' | 'bottom';
    editLabel?: string;
    timeText?: string | null;
    onCopy?: () => void;
    onSelectText?: () => void;
    onEdit?: () => void;
    onClose: () => void;
    onClosed: () => void;
    onVisibilityProgress: (visibility: number) => void;
  } = $props();

  const items = $derived.by((): ActionMenuItem[] => {
    const actions: ActionMenuItem[] = [];
    if (onCopy) actions.push({ id: 'copy', label: m.common_copy(), icon: Copy, onSelect: onCopy });
    if (onSelectText) actions.push({ id: 'selectText', label: m.chat_select_message_text(), icon: TextCursor, onSelect: onSelectText });
    if (onEdit) {
      actions.push({ id: 'edit', label: editLabel ?? m.common_edit(), icon: Pencil, onSelect: onEdit });
    }
    return actions;
  });
</script>

<!-- 消息区的渐隐遮罩会限制背景模糊；菜单挂到页面根部，气泡只用于定位。 -->
<ActionMenu
  {open}
  {items}
  {triggerElement}
  {onClose}
  {onVisibilityProgress}
  onoutroend={onClosed}
  side={placement}
  align="start"
  dismissBackdropLabel={m.common_close()}
>
  {#snippet footer()}
    {#if timeText}
      <div class="px-2.5 py-2 text-left font-mono text-[11px] whitespace-nowrap text-text-muted">
        {timeText}
      </div>
    {/if}
  {/snippet}
</ActionMenu>

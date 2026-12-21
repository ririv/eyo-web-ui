<script lang="ts">
  import type { UserTurn } from '../conversation/conversationTurns.js';
  import ChatRenderItemView from '../conversation/ChatRenderItemView.svelte';

  let {
    turn,
    onEdit,
    isEditing = false,
    onOpenThread,
  }: {
    turn: UserTurn;
    onEdit?: (bubble: HTMLElement) => void;
    isEditing?: boolean;
    onOpenThread: (threadId: string) => void;
  } = $props();
</script>

<div class="chat-user-turn w-full min-w-0">
  <ChatRenderItemView item={turn.entry.item} {onOpenThread} {onEdit} {isEditing} />
</div>

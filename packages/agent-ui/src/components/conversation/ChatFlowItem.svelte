<script lang="ts">
  import type { Snippet } from 'svelte';
  import { animateConversationInsertion, type ConversationInsertionBatch } from './conversationInsertion.js';

  let {
    children,
    class: className = '',
    takeInsertionBatch = () => undefined,
    element = $bindable(),
  }: {
    children: Snippet;
    class?: string;
    takeInsertionBatch?: () => ConversationInsertionBatch | undefined;
    element?: HTMLDivElement;
  } = $props();
</script>

<div bind:this={element} class="chat-flow-item w-full min-w-0 {className}">
  <div class="chat-flow-item-content flow-root min-w-0" use:animateConversationInsertion={takeInsertionBatch}>
    {@render children()}
  </div>
</div>

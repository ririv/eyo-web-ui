<script lang="ts">
  import {
    CHAT_ATTENTION_LINE_CLASS,
    CHAT_ATTENTION_TEXT_CLASS,
  } from '../../styles/chatAttention.js';

  let { label, class: className = '' }: { label: string; class?: string } = $props();
</script>

<div class="flex items-center gap-3 px-1 {className}" role="note">
  <div class="h-px min-w-0 flex-1 {CHAT_ATTENTION_LINE_CLASS}" aria-hidden="true"></div>
  <span class="text-center text-[11px] font-medium {CHAT_ATTENTION_TEXT_CLASS}">{label}</span>
  <div class="h-px min-w-0 flex-1 {CHAT_ATTENTION_LINE_CLASS}" aria-hidden="true"></div>
</div>
